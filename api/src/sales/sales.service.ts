import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import mongoose, { Model, Types } from 'mongoose'
import { Sale, SaleDocument } from '../schemas/sale.schema'
import { User, UserDocument } from '../schemas/user.schema'
import { QRKit, QRKitDocument } from '../schemas/qrkit.schema'
import { EventsGateway } from '../events/events/events.gateway'
import { FirebaseService } from '../services/firebase/firebase.service'
import { CreatePendingSaleDto } from './dto/create-pending-sale.dto'
import { RecordSaleDto } from './dto/record-sale.dto'
import { EditSaleDto } from './dto/edit-sale.dto'
import { SalesQueryDto } from './dto/sales-query.dto'
import { RecordRepaymentDto } from './dto/record-repayment.dto'
import {
  MerchantCustomer,
  MerchantCustomerDocument,
} from '../schemas/merchant-customer.schema'
import { CloudinaryService } from '../users/services/cloudinary.service'
import { AccountLinkingService } from '../account-linking/account-linking.service'
import {
  PLANS,
  PLAN_STATE_PROJECTION,
  getEffectiveTier,
  getCollectEligibility,
} from '../merchant-plans/constants/plans'
import { CustomersService } from '../customers/customers.service'
import { MerchantReferralsService } from '../merchant-referrals/merchant-referrals.service'
import { PaystackService } from '../users/services/paystack.service'
import {
  OrderCheckout,
  OrderCheckoutDocument,
} from '../schemas/order-checkout.schema'
import { firespotChargeKobo, splitBreakdown } from '../payments/fees'
import { validatePaystackPaidValue } from '../payments/payment-validation'
import { CreatePaystackCollectSaleDto } from './dto/create-paystack-collect-sale.dto'
import {
  getMerchantPaystackChannels,
  type PaystackCollectionChannel,
} from '../payments/paystack-collection-channels'
import { Logger } from '@nestjs/common'
import { createHash } from 'crypto'
import {
  DailyCollectionUsage,
  DailyCollectionUsageDocument,
} from '../schemas/daily-collection-usage.schema'
import {
  PaystackPaymentAttempt,
  PaystackPaymentAttemptDocument,
} from '../schemas/paystack-payment-attempt.schema'
import {
  InitializePaystackSaleDto,
  ReconcilePaystackSaleDto,
} from './dto/initialize-paystack-sale.dto'
import { SmsService } from '../services/sms/sms.service'
import { generateReference } from '../common/reference'
import {
  MerchantSaleDraft,
  MerchantSaleDraftDocument,
} from '../schemas/merchant-sale-draft.schema'
import { SaveSaleDraftDto } from './dto/save-sale-draft.dto'

const CUSTOMER_COLLECTION_UNAVAILABLE_MESSAGE =
  'Payment failed. Please try another payment method'
const DAILY_LIMIT_ALERT_WINDOW_MS = 24 * 60 * 60 * 1000
const SALE_DRAFT_LIFETIME_MS = 2 * 24 * 60 * 60 * 1000

const saleCustomerPopulate = () => [
  { path: 'customerId' },
  { path: 'customerUserId', select: 'profilePhotoUrl' },
]

const FAILED_PAYSTACK_ATTEMPTS: Array<'failed' | 'abandoned'> = ['failed', 'abandoned']
// A customer's activity with one business is short; this caps a runaway list.
const CUSTOMER_MERCHANT_ACTIVITY_LIMIT = 200

/** What recordOrderSale needs from a handed-over order. */
export interface BookingBalanceSaleInput extends OrderSaleInput {
  /** The payment's own reference: BKB- for Paystack, BKC- for cash. */
  reference: string
  method: 'paystack' | 'cash'
}

export interface OrderSaleInput {
  id: Types.ObjectId
  merchantId: Types.ObjectId
  total: number
  description: string
  completedAt: Date
  customerUserId?: Types.ObjectId
  customerName?: string
  customerPhone?: string
  channel?: string
  paystackFee?: number
  paystackReference?: string
  paystackTransactionId?: number
  items: Array<{
    productId: string
    productName: string
    productImageUrl?: string
    price: number
    quantity: number
    selectedVariant?: Record<string, unknown>
  }>
}

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name)

  constructor(
    @InjectModel(Sale.name) private saleModel: Model<SaleDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(QRKit.name) private qrKitModel: Model<QRKitDocument>,
    @InjectModel(MerchantCustomer.name)
    private customerModel: Model<MerchantCustomerDocument>,
    private eventsGateway: EventsGateway,
    private firebaseService: FirebaseService,
    private cloudinaryService: CloudinaryService,
    private accountLinkingService: AccountLinkingService,
    private customersService: CustomersService,
    private merchantReferralsService: MerchantReferralsService,
    private paystackService: PaystackService,
    private smsService: SmsService,
    @InjectModel(DailyCollectionUsage.name)
    private dailyCollectionUsageModel: Model<DailyCollectionUsageDocument>,
    @InjectModel(PaystackPaymentAttempt.name)
    private paystackPaymentAttemptModel: Model<PaystackPaymentAttemptDocument>,
    @InjectModel(MerchantSaleDraft.name)
    private merchantSaleDraftModel: Model<MerchantSaleDraftDocument>,
    @InjectModel(OrderCheckout.name)
    private orderCheckoutModel: Model<OrderCheckoutDocument>,
  ) {}

  private saleDraftExpiry() {
    return new Date(Date.now() + SALE_DRAFT_LIFETIME_MS)
  }

  private saleDraftId(value: string) {
    if (!Types.ObjectId.isValid(value)) {
      throw new BadRequestException('Sale draft id is invalid')
    }
    return new Types.ObjectId(value)
  }

  private validateSaleDraft(dto: SaveSaleDraftDto) {
    for (const item of dto.items) {
      if (
        item.selectedVariant &&
        JSON.stringify(item.selectedVariant).length > 4_000
      ) {
        throw new BadRequestException('Selected variant is too large')
      }
    }
  }

  async getSaleDrafts(merchantId: string) {
    return this.merchantSaleDraftModel
      .find({
        merchantId: new Types.ObjectId(merchantId),
        expiresAt: { $gt: new Date() },
      })
      .sort({ updatedAt: -1 })
      .populate('customerId')
      .exec()
  }

  async createSaleDraft(merchantId: string, dto: SaveSaleDraftDto) {
    this.validateSaleDraft(dto)
    if (dto.customerId) {
      await this.requireMerchantRelationship(merchantId, dto.customerId)
    }
    const draft = new this.merchantSaleDraftModel({
      ...dto,
      description: this.normalizeDescription(dto.description) || '',
      merchantId: new Types.ObjectId(merchantId),
      customerId: dto.customerId
        ? new Types.ObjectId(dto.customerId)
        : undefined,
      expiresAt: this.saleDraftExpiry(),
    })
    await draft.save()
    return draft.populate('customerId')
  }

  async updateSaleDraft(
    merchantId: string,
    draftId: string,
    dto: SaveSaleDraftDto,
  ) {
    this.validateSaleDraft(dto)
    if (dto.customerId) {
      await this.requireMerchantRelationship(merchantId, dto.customerId)
    }
    const values: Record<string, unknown> = {
      ...dto,
      description: this.normalizeDescription(dto.description) || '',
      expiresAt: this.saleDraftExpiry(),
    }
    delete values.customerId
    const unset: Record<string, 1> = {}
    if (dto.customerId) {
      values.customerId = new Types.ObjectId(dto.customerId)
    } else {
      unset.customerId = 1
    }
    if (!dto.paymentMethod) unset.paymentMethod = 1
    if (!dto.dueDate) unset.dueDate = 1

    const draft = await this.merchantSaleDraftModel
      .findOneAndUpdate(
        {
          _id: this.saleDraftId(draftId),
          merchantId: new Types.ObjectId(merchantId),
        },
        {
          $set: values,
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { new: true, runValidators: true },
      )
      .populate('customerId')
      .exec()
    if (!draft) throw new NotFoundException('Sale draft not found')
    return draft
  }

  async deleteSaleDraft(merchantId: string, draftId: string) {
    const result = await this.merchantSaleDraftModel.deleteOne({
      _id: this.saleDraftId(draftId),
      merchantId: new Types.ObjectId(merchantId),
    })
    if (!result.deletedCount) throw new NotFoundException('Sale draft not found')
    return { success: true }
  }

  async clearSaleDrafts(merchantId: string) {
    const result = await this.merchantSaleDraftModel.deleteMany({
      merchantId: new Types.ObjectId(merchantId),
    })
    return { count: result.deletedCount }
  }

  private evaluateReferralVolume(merchantId: string | Types.ObjectId) {
    void this.merchantReferralsService
      .evaluateReferredMerchant(merchantId)
      .catch((error) =>
        console.error('Failed to evaluate merchant referral:', error),
      )
  }

  // Saves a status change out of PENDING only if no concurrent request has
  // already moved the sale on. Without the filter, a confirm and a cancel that
  // both read PENDING would both save, and the later one would silently win.
  private async savePendingTransition(
    sale: SaleDocument,
    filter: Record<string, unknown> = {},
  ): Promise<SaleDocument> {
    sale.$where = { ...filter, status: 'PENDING' }
    try {
      return await sale.save()
    } catch (error) {
      if (error instanceof mongoose.Error.DocumentNotFoundError) {
        throw new ConflictException(
          'This sale was just updated elsewhere. Refresh to see its latest status.',
        )
      }
      throw error
    }
  }

  private emitSaleEvent(event: string, sale: SaleDocument) {
    const payload =
      typeof sale.toObject === 'function' ? sale.toObject() : { ...sale }
    delete payload.paystackAuthorizationDetails
    this.eventsGateway.server.to(sale.merchantId.toString()).emit(event, payload)
    // Anyone can subscribe to a sale's status. Never broadcast bank details or
    // customer identity into that public room.
    this.eventsGateway.server.to(`sale-${sale._id.toString()}`).emit(event, {
      id: sale._id,
      status: sale.status,
      cancelledBy: sale.cancelledBy,
    })
  }

  private assertPayerIsNotMerchant(
    merchantId: string | Types.ObjectId,
    payerUserId?: string,
  ): void {
    if (payerUserId && String(merchantId) === String(payerUserId)) {
      throw new ForbiddenException("You can't pay your own account")
    }
  }

  private async attachPaymentPayer(sale: SaleDocument, userId?: string) {
    if (!userId || !Types.ObjectId.isValid(userId)) {
      throw new ForbiddenException('Sign in to continue with payment')
    }
    this.assertPayerIsNotMerchant(sale.merchantId, userId)
    if (sale.customerUserId && String(sale.customerUserId) !== userId) {
      throw new ForbiddenException('This payment belongs to another customer')
    }
    const payer = await this.userModel.findById(userId).exec()
    if (!payer?.fullName?.trim()) {
      throw new ForbiddenException('Enter your full name to continue')
    }
    const relationship = await this.customersService.findOrCreateForUser(
      sale.merchantId,
      userId,
    )
    if (!relationship?.userId) {
      throw new UnprocessableEntityException(
        'Could not link your customer profile. Please try again.',
      )
    }
    sale.customerUserId = relationship.userId
    sale.customerId = relationship._id as Types.ObjectId
    sale.customerName = payer.fullName.trim()
    sale.customerPhone = payer.fullPhoneNumber
    if (sale.isNew === false) {
      const claim = await this.saleModel.updateOne(
        {
          _id: sale._id,
          status: 'PENDING',
          $or: [
            { customerUserId: { $exists: false } },
            { customerUserId: null },
            { customerUserId: new Types.ObjectId(userId) },
          ],
        },
        {
          $set: {
            customerUserId: sale.customerUserId,
            customerId: sale.customerId,
            customerName: sale.customerName,
            customerPhone: sale.customerPhone,
          },
        },
      ).exec()
      if (!claim.matchedCount) {
        throw new ForbiddenException('This payment belongs to another customer')
      }
    }
  }

  private payerEmailForUser(
    user?: { fullPhoneNumber?: string; _id?: any } | null,
  ): string {
    if (user?.fullPhoneNumber) {
      const digits = user.fullPhoneNumber.replace(/\D/g, '')
      if (digits) return `${digits}@firespot.co`
    }
    return 'generalcustomer@firespot.co'
  }

  private payerEmailAlias(identity: string): string {
    const digest = createHash('sha256')
      .update(`firespot-paystack-payer:${identity}`)
      .digest('hex')
      .slice(0, 32)
    return `payer+${digest}@firespot.co`
  }

  private paystackCallbackUrl(sale: SaleDocument): string {
    const frontendUrl = (
      process.env.FRONTEND_URL || 'https://lite.firespot.co'
    ).replace(/\/$/, '')
    return `${frontendUrl}/pay/${encodeURIComponent(sale.serialNumber || '')}?saleId=${encodeURIComponent(String(sale._id))}&payment=paystack-return`
  }

  private paymentMethodForPaystackChannel(channel?: string): string {
    const labels: Record<string, string> = {
      card: 'Card',
      bank_transfer: 'Bank Transfer',
      bank: 'Bank',
      ussd: 'USSD',
      qr: 'QR',
      apple_pay: 'Apple Pay',
      payattitude: 'Payattitude',
      mobile_money: 'Mobile Money',
      eft: 'EFT',
      capitec_pay: 'Capitec Pay',
    }
    return (channel && labels[channel]) || 'Other'
  }

  private resolvePaystackChannel(
    merchant: UserDocument,
    requestedChannel?: string,
  ): PaystackCollectionChannel {
    const enabled = getMerchantPaystackChannels(merchant)
    const resolved =
      getEffectiveTier(merchant) === 'LITE'
        ? enabled[0]
        : (requestedChannel as PaystackCollectionChannel | undefined) ||
          enabled[0]
    if (!resolved || !enabled.includes(resolved)) {
      throw new BadRequestException(
        'That payment channel is not currently available.',
      )
    }
    return resolved
  }

  private collectionDay(now = new Date()): {
    dayKey: string
    startOfDay: Date
    endOfDay: Date
  } {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Lagos',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)
    const value = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value || ''
    const dayKey = `${value('year')}-${value('month')}-${value('day')}`
    // Nigeria is UTC+1 year-round and does not observe daylight saving time.
    const startOfDay = new Date(`${dayKey}T00:00:00.000+01:00`)
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000)
    return { dayKey, startOfDay, endOfDay }
  }

  isSaleExpired(sale: {
    createdAt?: Date | string
    status?: string
    receiptUrl?: string
    customerMarkedPaidAt?: Date | string
  }): boolean {
    if (sale.status !== 'PENDING') return false
    if (sale.receiptUrl || sale.customerMarkedPaidAt) return false
    const createdAt = sale.createdAt ? new Date(sale.createdAt) : new Date()
    const { endOfDay } = this.collectionDay(createdAt)
    return Date.now() >= endOfDay.getTime()
  }

  private async recordedAmountForDay(
    merchantId: string | Types.ObjectId,
    startOfDay: Date,
    endOfDay: Date,
  ): Promise<number> {
    const todaysSales = await this.saleModel
      .find({
        merchantId: new Types.ObjectId(merchantId),
        isCollection: true,
        status: { $in: ['CONFIRMED', 'OUTSTANDING'] },
        recordedAt: { $gte: startOfDay, $lt: endOfDay },
        orderId: { $exists: false },
      })
      .select('status amount amountPaid')
      .exec()

    const fromSales = todaysSales.reduce((sum, sale) => {
      if (sale.status === 'CONFIRMED') {
        return sum + (sale.amountPaid ?? sale.amount ?? 0)
      }
      return sum + (sale.amountPaid ?? 0)
    }, 0)
    // Order payments count from the moment they are paid. The sale written at
    // handover carries orderId and is left out above.
    const paidOrders = await this.orderCheckoutModel
      .find({
        merchantId: new Types.ObjectId(merchantId),
        status: 'paid',
        paidAt: { $gte: startOfDay, $lt: endOfDay },
      })
      .select('total')
      .lean<Array<{ total: number }>>()
      .exec()
    return (
      fromSales +
      paidOrders.reduce((sum, checkout) => sum + (checkout.total || 0), 0)
    )
  }

  /**
   * Holds part of the shop's daily collection limit for an order payment and
   * checks the shop can take online payments at all. Returns the day it is
   * held against, for releaseOrderCollection.
   */
  async reserveOrderCollection(
    merchantId: string,
    amount: number,
  ): Promise<string> {
    const merchant = await this.userModel.findById(merchantId).exec()
    if (!merchant) throw new NotFoundException('Merchant not found')
    await this.assertCanCollect(merchant._id)
    return this.reservePaystackDailyCap(merchant, amount)
  }

  async releaseOrderCollection(
    merchantId: Types.ObjectId | string,
    dayKey?: string,
    amount?: number,
  ): Promise<void> {
    await this.releasePaystackDailyCap(
      new Types.ObjectId(String(merchantId)),
      dayKey,
      amount,
    )
  }

  /**
   * The sale for a handed-over order: Collected, paid through Paystack when
   * the customer checked out. Safe to repeat; one sale per order.
   */
  async recordOrderSale(order: OrderSaleInput): Promise<SaleDocument> {
    return this.recordPaidSale({ orderId: order.id }, 'Order', order)
  }

  /**
   * The sale for a confirmed booking's deposit, paid through Paystack when
   * the customer booked. Safe to repeat; one sale per booking.
   */
  async recordBookingSale(booking: OrderSaleInput): Promise<SaleDocument> {
    return this.recordPaidSale({ bookingId: booking.id }, 'Booking', booking)
  }

  /**
   * One payment towards a booking's balance on the day: through Paystack, or
   * cash the shop took. Safe to repeat for the same reference.
   */
  async recordBookingBalanceSale(
    payment: BookingBalanceSaleInput,
  ): Promise<SaleDocument> {
    const key = { reference: payment.reference, bookingBalanceOf: payment.id }
    if (payment.method === 'paystack') {
      return this.recordPaidSale(key, 'Booking', payment)
    }
    const existing = await this.saleModel.findOne(key).exec()
    if (existing) return existing
    const relationship = payment.customerUserId
      ? await this.customersService.findOrCreateForUser(
          payment.merchantId,
          payment.customerUserId,
        )
      : undefined
    const sale = await this.saleModel.create({
      merchantId: payment.merchantId,
      ...key,
      source: 'Booking',
      status: 'CONFIRMED',
      description: payment.description,
      amount: payment.total,
      customerUserId: payment.customerUserId,
      customerName: payment.customerName,
      customerPhone: payment.customerPhone,
      customerId: relationship?._id,
      items: payment.items,
      recordedAt: payment.completedAt,
      paymentMethod: 'Cash',
      isPaidInFull: true,
      amountPaid: payment.total,
      totalDue: payment.total,
      balanceOwed: 0,
      repayments: [
        {
          amount: payment.total,
          paymentMethod: 'Cash',
          recordedAt: payment.completedAt,
        },
      ],
    })
    this.emitSaleEvent('sale.confirmed', sale)
    return sale
  }

  private async recordPaidSale(
    key:
      | { orderId: Types.ObjectId }
      | { bookingId: Types.ObjectId }
      | { reference: string; bookingBalanceOf: Types.ObjectId },
    source: 'Order' | 'Booking',
    order: OrderSaleInput,
  ): Promise<SaleDocument> {
    const existing = await this.saleModel.findOne(key).exec()
    if (existing) return existing
    const breakdown = splitBreakdown(order.total, order.paystackFee)
    const paymentMethod = this.paymentMethodForPaystackChannel(order.channel)
    const relationship = order.customerUserId
      ? await this.customersService.findOrCreateForUser(
          order.merchantId,
          order.customerUserId,
        )
      : undefined
    try {
      const sale = await this.saleModel.create({
        merchantId: order.merchantId,
        ...key,
        source,
        status: 'CONFIRMED',
        description: order.description,
        amount: order.total,
        customerUserId: order.customerUserId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerId: relationship?._id,
        items: order.items,
        recordedAt: order.completedAt,
        isCollection: true,
        paymentRail: 'paystack',
        paymentMethod,
        channel: order.channel,
        paystackReference: order.paystackReference,
        paystackTransactionId: order.paystackTransactionId,
        grossAmount: breakdown.gross,
        paystackFee: breakdown.paystackFee,
        firespotFee: breakdown.firespotFee,
        netAmount: breakdown.net,
        settlementStatus: 'pending',
        isPaidInFull: true,
        amountPaid: breakdown.gross,
        totalDue: breakdown.gross,
        balanceOwed: 0,
        repayments: [
          {
            amount: breakdown.gross,
            paymentMethod,
            recordedAt: order.completedAt,
          },
        ],
      })
      this.emitSaleEvent('sale.confirmed', sale)
      return sale
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const raced = await this.saleModel.findOne(key).exec()
        if (raced) return raced
      }
      throw error
    }
  }

  /** The Paystack email for a customer, the same one QR payments use. */
  paystackEmailFor(user?: { fullPhoneNumber?: string } | null): string {
    return this.payerEmailForUser(user)
  }

  private async notifyMerchantOfCollectionLimit(params: {
    merchant: UserDocument
    tier: keyof typeof PLANS
    cap: number
    attemptedAmount: number
    remainingAmount: number
  }): Promise<void> {
    const { merchant, tier, cap, attemptedAmount, remainingAmount } = params
    if (!merchant.fullPhoneNumber) return

    const frontendUrl = (
      process.env.FRONTEND_URL || 'https://lite.firespot.co'
    ).replace(/\/$/, '')
    const message =
      `Firespot: A ₦${attemptedAmount.toLocaleString('en-NG')} payment failed because only ` +
      `₦${remainingAmount.toLocaleString('en-NG')} remains on your ₦${cap.toLocaleString('en-NG')} ${tier} daily collection limit. ` +
      `Upgrade to collect more: ${frontendUrl}/plans`

    try {
      // Mock delivery is only a console log, so keep it repeatable while
      // testing. The rolling anti-spam claim remains mandatory for real SMS.
      if (this.smsService.isMockEnabled()) {
        await this.smsService.sendSms(merchant.fullPhoneNumber, message)
        return
      }

      const cutoff = new Date(Date.now() - DAILY_LIMIT_ALERT_WINDOW_MS)
      const claim = await this.userModel
        .updateOne(
          {
            _id: merchant._id,
            $or: [
              { lastDailyLimitAlertAt: { $exists: false } },
              { lastDailyLimitAlertAt: { $lte: cutoff } },
            ],
          },
          { $set: { lastDailyLimitAlertAt: new Date() } },
        )
        .exec()

      if (claim.modifiedCount !== 1) return

      await this.smsService.sendSms(merchant.fullPhoneNumber, message)
    } catch (error) {
      this.logger.error(
        `Could not send daily collection limit SMS to merchant ${merchant._id}: ${error}`,
      )
    }
  }

  private async reservePaystackDailyCap(
    merchant: UserDocument,
    amount: number,
  ): Promise<string> {
    const tier = getEffectiveTier(merchant)
    if (!tier || !PLANS[tier]) {
      throw new ForbiddenException(
        'A business plan is required to collect payments.',
      )
    }

    const cap = PLANS[tier].dailyCap
    const { dayKey, startOfDay, endOfDay } = this.collectionDay()
    const merchantId = new Types.ObjectId(String(merchant._id))
    await this.reconcileStalePaystackReservations(merchantId, dayKey)
    const recordedToday = await this.recordedAmountForDay(
      merchantId,
      startOfDay,
      endOfDay,
    )

    try {
      await this.dailyCollectionUsageModel.updateOne(
        { merchantId, dayKey },
        { $setOnInsert: { merchantId, dayKey, reservedAmount: 0 } },
        { upsert: true },
      )
    } catch (error) {
      // Concurrent first reservations can race on the compound unique index.
      // The winning document is exactly the one the atomic claim below needs.
      const code =
        error && typeof error === 'object' && 'code' in error
          ? error.code
          : undefined
      if (code !== 11000) throw error
    }

    const reserved = await this.dailyCollectionUsageModel
      .findOneAndUpdate(
        {
          merchantId,
          dayKey,
          $expr: {
            $lte: [
              {
                $add: [
                  recordedToday,
                  { $ifNull: ['$reservedAmount', 0] },
                  amount,
                ],
              },
              cap,
            ],
          },
        },
        { $inc: { reservedAmount: amount } },
        { returnDocument: 'after' },
      )
      .exec()

    if (!reserved) {
      const usage = await this.dailyCollectionUsageModel
        .findOne({ merchantId, dayKey })
        .exec()
      const remainingAmount = Math.max(
        0,
        this.roundMoney(
          cap - recordedToday - Number(usage?.reservedAmount || 0),
        ),
      )
      await this.notifyMerchantOfCollectionLimit({
        merchant,
        tier,
        cap,
        attemptedAmount: amount,
        remainingAmount,
      })
      throw new UnprocessableEntityException({
        code: 'PAYMENT_UNAVAILABLE',
        message: CUSTOMER_COLLECTION_UNAVAILABLE_MESSAGE,
      })
    }

    return dayKey
  }

  private async reconcileStalePaystackReservations(
    merchantId: Types.ObjectId,
    dayKey: string,
  ): Promise<void> {
    const recheckBefore = new Date(Date.now() - 15 * 60 * 1000)
    const stale = await this.saleModel
      .find({
        merchantId,
        status: 'PENDING',
        paystackReference: { $exists: true },
        capReservationDay: dayKey,
        capReservationStatus: 'active',
        createdAt: { $lte: recheckBefore },
        $or: [
          { capReservationLastCheckedAt: { $exists: false } },
          { capReservationLastCheckedAt: { $lte: recheckBefore } },
        ],
      })
      .select(
        'paystackReference capReservationDay capReservationAmount merchantId',
      )
      .limit(20)
      .exec()

    const terminalStatuses = new Set(['abandoned', 'failed', 'reversed'])
    for (const sale of stale) {
      try {
        const verification = await this.paystackService.verifyTransaction(
          sale.paystackReference!,
        )
        if (verification.status === 'success') {
          await this.confirmPaystackSale(sale.paystackReference!, {
            status: verification.status,
            reference: verification.reference,
            amount: verification.amount,
            channel: verification.channel,
            currency: verification.currency,
            fees: verification.fees,
            domain: verification.domain,
            paid_at: verification.paidAt,
          })
          continue
        }

        if (terminalStatuses.has(verification.status)) {
          const attempt = await this.paystackPaymentAttemptModel
            .findOne({ reference: sale.paystackReference })
            .exec()
          if (attempt) {
            await this.releaseFailedPaystackAttempt(
              attempt,
              verification.status,
            )
          }
          const released = await this.saleModel
            .findOneAndUpdate(
              {
                _id: sale._id,
                status: 'PENDING',
                capReservationStatus: 'active',
              },
              {
                $set: {
                  capReservationStatus: 'released',
                  capReservationLastCheckedAt: new Date(),
                  paystackAttemptStatus:
                    verification.status === 'abandoned'
                      ? 'abandoned'
                      : 'failed',
                },
                $unset: {
                  paymentRail: 1,
                  paystackReference: 1,
                },
              },
              { returnDocument: 'after' },
            )
            .exec()
          if (released && !attempt) {
            await this.releasePaystackDailyCap(
              released.merchantId,
              released.capReservationDay,
              released.capReservationAmount,
            )
          }
          continue
        }

        await this.saleModel.updateOne(
          { _id: sale._id, status: 'PENDING' },
          { $set: { capReservationLastCheckedAt: new Date() } },
        )
      } catch (error) {
        this.logger.warn(
          `Could not reconcile collection reservation ${sale.paystackReference}: ${error}`,
        )
      }
    }
  }

  private async releasePaystackDailyCap(
    merchantId: Types.ObjectId,
    dayKey?: string,
    amount?: number,
  ): Promise<void> {
    if (!dayKey || !amount || amount <= 0) return
    await this.dailyCollectionUsageModel.updateOne(
      { merchantId, dayKey, reservedAmount: { $gte: amount } },
      { $inc: { reservedAmount: -amount } },
    )
  }

  private async requirePendingCustomerSale(
    saleId: string,
    serialNumber: string,
    customerFingerprint: string,
  ): Promise<SaleDocument> {
    if (
      !mongoose.isValidObjectId(saleId) ||
      !serialNumber?.trim() ||
      !customerFingerprint?.trim()
    ) {
      throw new NotFoundException('Sale not found')
    }

    const sale = await this.saleModel.findOne({
      _id: saleId,
      serialNumber: serialNumber.trim().toUpperCase(),
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'This transaction is no longer awaiting payment',
      )
    }
    if (this.isSaleExpired(sale)) {
      throw new UnprocessableEntityException('This sale expired at midnight.')
    }
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'This payment is being confirmed automatically by Paystack.',
      )
    }

    const normalizedFingerprint = customerFingerprint.trim()
    if (
      sale.customerFingerprint &&
      sale.customerFingerprint !== normalizedFingerprint
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }
    if (!sale.customerFingerprint) {
      sale.customerFingerprint = normalizedFingerprint
    }
    sale.paymentRail = 'manual_transfer'

    return sale
  }

  private assertMerchantCanRecordSale(sale: SaleDocument): void {
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'Paystack payments are recorded automatically after Paystack confirms receipt of funds.',
      )
    }
  }

  private roundMoney(value: number): number {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100
  }

  private normalizeDescription(description?: string): string | undefined {
    const normalized = description?.trim()
    return normalized || undefined
  }

  private async requireMerchantRelationship(
    merchantId: string | Types.ObjectId,
    customerId?: string | Types.ObjectId,
  ): Promise<MerchantCustomerDocument> {
    if (!customerId || !Types.ObjectId.isValid(customerId.toString())) {
      throw new BadRequestException(
        'Select a valid customer relationship for this transaction',
      )
    }

    const customer = await this.customerModel
      .findOne({
        _id: new Types.ObjectId(customerId.toString()),
        merchantId: new Types.ObjectId(merchantId.toString()),
      })
      .exec()

    if (!customer) {
      throw new BadRequestException(
        'Select a valid customer relationship for this transaction',
      )
    }

    return customer
  }

  /**
   * The server owns the relationship between total, paid amount and balance.
   * Clients may send the derived fields for display compatibility, but they
   * cannot persist a contradictory set of values.
   */
  private normalizeRecordedAmounts(
    dto: RecordSaleDto,
    hasCustomer: boolean,
  ): {
    total: number
    amountPaid: number
    balanceOwed: number
    isPaidInFull: boolean
  } {
    const total = this.roundMoney(dto.amount)
    if (!Number.isFinite(total) || total <= 0) {
      throw new BadRequestException('Sale amount must be greater than zero')
    }

    if (dto.isPaidInFull !== false) {
      return {
        total,
        amountPaid: total,
        balanceOwed: 0,
        isPaidInFull: true,
      }
    }

    const amountPaid = this.roundMoney(dto.amountPaid ?? 0)
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      throw new BadRequestException(
        'Enter an amount paid for a partial payment',
      )
    }
    if (amountPaid >= total) {
      throw new BadRequestException(
        'A partial payment must be less than the total amount',
      )
    }
    if (!hasCustomer) {
      throw new BadRequestException(
        'Select the customer who owes the outstanding balance',
      )
    }
    if (dto.dueDate && Number.isNaN(new Date(dto.dueDate).getTime())) {
      throw new BadRequestException('Enter a valid due date')
    }

    return {
      total,
      amountPaid,
      balanceOwed: this.roundMoney(total - amountPaid),
      isPaidInFull: false,
    }
  }

  /**
   * Hard-blocks starting or confirming a collection once the merchant's plan
   * daily cap is reached. Recorded sales never call this method and never
   * contribute to recordedAmountForDay.
   *
   * The cap comes from getEffectiveTier, not the raw planTier: a merchant
   * whose subscription lapsed past its grace window is capped at the LITE
   * floor rather than keeping the tier they stopped paying for.
   *
   * Grandfathered merchants (no planTier) are exempt — they predate plans, and
   * capping them on deploy would break active businesses.
   */
  private async assertDailyCap(
    merchantId: string | Types.ObjectId,
    incomingAmount = 0,
  ): Promise<void> {
    const merchant = await this.userModel
      .findById(merchantId)
      // Must project every field the resolver reads — a missing one silently
      // changes the cap rather than failing. PLAN_STATE_PROJECTION is the
      // single source for that list.
      .select(PLAN_STATE_PROJECTION)
      .exec()

    if (!merchant) return
    const tier = getEffectiveTier(merchant)
    if (!tier || !PLANS[tier]) return // grandfathered / no plan → exempt

    const cap = PLANS[tier].dailyCap
    const { dayKey, startOfDay, endOfDay } = this.collectionDay()
    const recordedToday = await this.recordedAmountForDay(
      merchantId,
      startOfDay,
      endOfDay,
    )
    const usage = await this.dailyCollectionUsageModel
      .findOne({ merchantId: new Types.ObjectId(merchantId), dayKey })
      .exec()
    const reservedToday = usage?.reservedAmount || 0

    if (recordedToday + reservedToday + incomingAmount > cap) {
      throw new UnprocessableEntityException(
        `Daily limit reached. Your ${tier} plan allows up to ₦${cap.toLocaleString()} per day. Upgrade to collect more.`,
      )
    }
  }

  /**
   * Resolves the Firespot account behind a merchant's Customer record so a
   * merchant-recorded sale surfaces in that customer's Activity. Uses the
   * Customer's cached userId, else resolves/creates by phone and backfills the
   * Customer (covers records created before account-linking existed).
   * Best-effort: returns undefined on any failure so recording never breaks.
   */
  private async resolveCustomerUserId(
    customerId?: string | Types.ObjectId,
  ): Promise<Types.ObjectId | undefined> {
    if (!customerId) return undefined
    try {
      const customer = await this.customerModel.findById(customerId).exec()
      if (!customer) return undefined
      if (customer.userId) return customer.userId as Types.ObjectId

      const user = await this.accountLinkingService.resolveOrCreateUserByPhone(
        customer.phoneNumber,
      )
      if (!user?._id) return undefined

      customer.userId = user._id as Types.ObjectId
      await customer.save()
      return user._id as Types.ObjectId
    } catch {
      return undefined
    }
  }

  async createPendingSale(
    dto: CreatePendingSaleDto,
    payerUserId?: string,
  ): Promise<Sale> {
    this.assertPayerIsNotMerchant(dto.merchantId, payerUserId)
    const description = this.normalizeDescription(dto.description)

    // Check if this fingerprint has any confirmed sales for this merchant already
    const confirmedSalesCount = await this.saleModel.countDocuments({
      merchantId: dto.merchantId,
      customerFingerprint: dto.customerFingerprint,
      status: 'CONFIRMED',
    })

    const customerType = confirmedSalesCount > 0 ? 'Repeat' : 'New'
    const customerPurchaseCount = confirmedSalesCount + 1 // Including this potential sale

    // Generate unique reference
    const reference = generateReference('SL-', 12)

    let qrKitName = undefined
    if (dto.serialNumber) {
      const qrKit = await this.qrKitModel.findOne({
        serialNumber: dto.serialNumber.toUpperCase(),
      })
      if (qrKit) {
        qrKitName = qrKit.name || qrKit.serialNumber
      }
    }

    const merchantObjectId = new Types.ObjectId(dto.merchantId)
    const sale = new this.saleModel({
      ...dto,
      description,
      merchantId: merchantObjectId,
      // Never trust customer identity supplied by the browser. The verified
      // payer and merchant relationship are attached below before saving.
      customerUserId: undefined,
      customerId: undefined,
      customerName: undefined,
      // Pending payment intent is not an accounting record or a debt.
      isPaidInFull: undefined,
      amountPaid: undefined,
      totalDue: undefined,
      balanceOwed: undefined,
      dueDate: undefined,
      customerType,
      customerPurchaseCount,
      reference,
      qrKitName,
      status: 'PENDING',
    })

    await this.attachPaymentPayer(sale, payerUserId)
    await sale.save()

    // Emit event to the merchant's room
    this.eventsGateway.server.to(dto.merchantId).emit('sale.pending', sale)

    // Send Firebase push notification
    try {
      const merchant = await this.userModel
        .findById(dto.merchantId)
        .select('fcmTokens businessName')
        .exec()
      if (merchant?.fcmTokens?.length) {
        const title = 'New Pending Sale 💰'
        const body = `You have a new pending sale ${sale.amount ? `of ₦${sale.amount.toLocaleString()}` : ''} at ${sale.qrKitName || 'your terminal'}.`

        await this.firebaseService.sendPushNotification(
          merchant.fcmTokens,
          title,
          body,
          {
            saleId: sale._id.toString(),
            type: 'sale.pending',
            click_action: '/history', // Link to history page or relevant drawer
          },
        )
      }
    } catch (error) {
      // Don't fail the request if notification fails
      console.error('Failed to send push notification:', error)
    }

    return sale
  }

  //RANDOM REF?
  /**
   * Blocks initiating a collection without a verified plan.
   *
   * Only merchant-initiated collections are gated. Recording — including a
   * customer scanning the merchant's QR, which produces isCollection:false —
   * is always allowed, so QR kits keep working without a plan.
   */
  private async assertCanCollect(
    merchantId: string | Types.ObjectId,
  ): Promise<void> {
    const merchant = await this.userModel
      .findById(merchantId)
      .select(PLAN_STATE_PROJECTION)
      .exec()
    if (!merchant) return

    const { canCollect, reason } = getCollectEligibility(merchant)
    if (canCollect) return

    throw new ForbiddenException({
      message:
        reason === 'kyc_incomplete'
          ? 'Finish verifying your identity to start collecting payments.'
          : 'Upgrade to a Firespot Business plan to collect payments. You can still record sales.',
      reason,
    })
  }

  async createPendingCollectSale(
    merchantId: string,
    dto: CreatePendingSaleDto,
  ): Promise<Sale> {
    const description = this.normalizeDescription(dto.description)
    await this.assertCanCollect(merchantId)
    await this.assertDailyCap(merchantId, dto.amount || 0)

    const firstKit = await this.qrKitModel
      .findOne({
        merchantId: new Types.ObjectId(merchantId),
        activationStatus: 'activated',
      })
      .sort({ createdAt: 1 })
      .exec()

    const relationship = dto.customerId
      ? await this.requireMerchantRelationship(merchantId, dto.customerId)
      : undefined
    const linkedUserId =
      relationship?.userId ??
      (relationship
        ? await this.resolveCustomerUserId(relationship._id)
        : undefined)

    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = new this.saleModel({
      ...dto,
      description,
      merchantId: merchantObjectId,
      status: 'PENDING',
      source: 'QR scan',
      isCollection: true,
      reference: generateReference('SL-', 12),
      serialNumber: firstKit?.serialNumber,
      qrKitName: firstKit?.name || firstKit?.serialNumber,
      // A collection request is not a recorded payment or a debt. These
      // accounting fields are only derived when the merchant records it.
      isPaidInFull: undefined,
      amountPaid: undefined,
      totalDue: undefined,
      balanceOwed: undefined,
      customerId: dto.customerId
        ? new Types.ObjectId(dto.customerId)
        : undefined,
      customerUserId: linkedUserId,
      items: dto.items || [],
    })

    await sale.save()

    await sale.populate(saleCustomerPopulate())

    // Emit event to merchant room
    this.eventsGateway.server.to(merchantId).emit('sale.pending', sale)
    return sale
  }

  async createPaystackCollectSale(
    dto: CreatePaystackCollectSaleDto,
    payerUserId?: string,
  ): Promise<{
    sale: Sale
    authorizationUrl: string
    accessCode: string
    paystackReference: string
  }> {
    const qrKit = await this.qrKitModel
      .findOne({
        serialNumber: dto.serialNumber,
        activationStatus: 'activated',
      })
      .exec()

    if (!qrKit || !qrKit.merchantId) {
      throw new NotFoundException('QR kit not found or unassigned')
    }

    const merchantId = String(qrKit.merchantId)
    this.assertPayerIsNotMerchant(merchantId, payerUserId)
    const merchant = await this.userModel.findById(merchantId).exec()
    if (!merchant) {
      throw new NotFoundException('Merchant not found')
    }

    if (!merchant.paystackSubaccountCode) {
      throw new BadRequestException(
        'Merchant has no Paystack subaccount. Collection via Paystack is unavailable.',
      )
    }

    const description = this.normalizeDescription(dto.description)
    const saleReference = generateReference('SL-', 12)
    const merchantObjectId = new Types.ObjectId(merchantId)

    const sale = new this.saleModel({
      merchantId: merchantObjectId,
      amount: dto.amount,
      description,
      status: 'PENDING',
      source: 'QR scan',
      isCollection: true,
      reference: saleReference,
      channel: dto.channel,
      serialNumber: dto.serialNumber,
      qrKitName: qrKit.name || dto.serialNumber,
      customerFingerprint: dto.customerFingerprint,
      paymentMethod: this.paymentMethodForPaystackChannel(dto.channel),
      items: dto.items || [],
    })

    try {
      await sale.save()
      const initialized = await this.initializePaystackForSale({
        sale,
        merchant,
        payerUserId,
        channel: dto.channel,
        customerFingerprint: dto.customerFingerprint,
        customerName: dto.customerName,
        cancelSaleOnFailure: true,
      })

      await sale.populate(saleCustomerPopulate())
      return initialized
    } catch (error) {
      if (sale._id && sale.status === 'PENDING') {
        await this.saleModel
          .updateOne(
            { _id: sale._id, status: 'PENDING' },
            { $set: { status: 'CANCELLED', cancelledBy: 'customer' } },
          )
          .exec()
          .catch(() => undefined)
      }
      throw error
    }
  }

  async initializeExistingPaystackSale(
    saleId: string,
    dto: InitializePaystackSaleDto,
    payerUserId?: string,
  ) {
    if (!Types.ObjectId.isValid(saleId)) {
      throw new NotFoundException('Sale not found')
    }

    const sale = await this.saleModel
      .findOne({
        _id: new Types.ObjectId(saleId),
        serialNumber: dto.serialNumber.trim().toUpperCase(),
      })
      .exec()
    if (!sale) throw new NotFoundException('Sale not found')
    this.assertPayerIsNotMerchant(sale.merchantId, payerUserId)
    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'This payment request can no longer be paid.',
      )
    }
    if (this.isSaleExpired(sale)) {
      throw new UnprocessableEntityException('This sale expired at midnight.')
    }
    if (sale.receiptUrl || sale.customerMarkedPaidAt) {
      throw new UnprocessableEntityException(
        'This payment is already using direct bank transfer.',
      )
    }
    if (
      sale.customerUserId &&
      payerUserId &&
      String(sale.customerUserId) !== payerUserId
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }
    const isAuthenticatedOwner = Boolean(
      sale.customerUserId &&
      payerUserId &&
      String(sale.customerUserId) === payerUserId,
    )
    if (
      !isAuthenticatedOwner &&
      sale.customerFingerprint &&
      sale.customerFingerprint !== dto.customerFingerprint
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }

    const activeAttempt = await this.paystackPaymentAttemptModel
      .findOne({
        saleId: sale._id,
        status: { $in: ['initializing', 'pending'] },
      })
      .sort({ createdAt: -1 })
      .exec()
    if (activeAttempt?.authorizationUrl) {
      return {
        sale,
        authorizationUrl: activeAttempt.authorizationUrl,
        accessCode: activeAttempt.accessCode || '',
        paystackReference: activeAttempt.reference,
      }
    }
    if (activeAttempt) {
      throw new UnprocessableEntityException(
        'This Paystack payment is still being initialized. Please try again shortly.',
      )
    }

    // Claim the sale before reserving the merchant's cap or creating a
    // transaction. This makes repeated taps idempotent and prevents two
    // Paystack attempts from being initialized for the same dynamic sale.
    const claimedSale = await this.saleModel
      .findOneAndUpdate(
        {
          _id: sale._id,
          status: 'PENDING',
          paymentRail: { $ne: 'paystack' },
          receiptUrl: { $exists: false },
          customerMarkedPaidAt: { $exists: false },
        },
        {
          $set: {
            paymentRail: 'paystack',
            paystackAttemptStatus: 'initializing',
          },
        },
        { returnDocument: 'after' },
      )
      .exec()
    if (!claimedSale) {
      throw new UnprocessableEntityException(
        'This payment method is already being initialized. Please try again shortly.',
      )
    }

    try {
      const merchant = await this.userModel
        .findById(claimedSale.merchantId)
        .exec()
      if (!merchant) throw new NotFoundException('Merchant not found')
      if (!merchant.paystackSubaccountCode) {
        throw new BadRequestException(
          'Merchant has no Paystack subaccount. Collection via Paystack is unavailable.',
        )
      }

      return await this.initializePaystackForSale({
        sale: claimedSale,
        merchant,
        payerUserId,
        channel: dto.channel,
        customerFingerprint: dto.customerFingerprint,
        customerName: claimedSale.customerName,
        cancelSaleOnFailure: false,
      })
    } catch (error) {
      // Validation or cap checks can fail before the shared initializer reaches
      // its own cleanup block. Release only this still-unstarted claim.
      await this.saleModel
        .updateOne(
          {
            _id: claimedSale._id,
            status: 'PENDING',
            paystackAttemptStatus: 'initializing',
            paystackReference: { $exists: false },
          },
          {
            $unset: { paymentRail: 1 },
            $set: { paystackAttemptStatus: 'failed' },
          },
        )
        .exec()
        .catch(() => undefined)
      throw error
    }
  }

  private async initializePaystackForSale(params: {
    sale: SaleDocument
    merchant: UserDocument
    payerUserId?: string
    channel?: string
    customerFingerprint?: string
    customerName?: string
    cancelSaleOnFailure: boolean
  }): Promise<{
    sale: Sale
    authorizationUrl: string
    accessCode: string
    paystackReference: string
  }> {
    const {
      sale,
      merchant,
      payerUserId,
      channel: requestedChannel,
      customerFingerprint,
      customerName,
      cancelSaleOnFailure,
    } = params
    await this.attachPaymentPayer(sale, payerUserId)
    await this.assertCanCollect(merchant._id)
    const channel = this.resolvePaystackChannel(merchant, requestedChannel)

    const amount = Number(sale.amount || 0)
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Sale amount must be greater than zero')
    }

    const paystackReference = generateReference('COL-', 12)
    const capReservationDay = await this.reservePaystackDailyCap(
      merchant,
      amount,
    )
    const amountKobo = Math.round(amount * 100)
    const merchantId = String(merchant._id)
    const payer =
      payerUserId && Types.ObjectId.isValid(payerUserId)
        ? await this.userModel.findById(payerUserId).exec()
        : null
    const payerPaystackEmail = payer
      ? this.payerEmailForUser(payer)
      : 'generalcustomer@firespot.co'
    const payerName = payer
      ? payer.fullName || undefined
      : customerName
    const payerPhone = payer?.fullPhoneNumber
    const callbackUrl = this.paystackCallbackUrl(sale)

    const attempt = new this.paystackPaymentAttemptModel({
      saleId: sale._id,
      merchantId: merchant._id,
      reference: paystackReference,
      amountKobo,
      channel,
      status: 'initializing',
      customerFingerprint,
      capReservationDay,
      capReservationAmount: amount,
      capReservationStatus: 'active',
    })

    sale.isCollection = true
    sale.paymentRail = 'paystack'
    sale.paystackAttemptStatus = 'initializing'
    sale.paystackReference = paystackReference
    sale.channel = channel
    sale.paymentMethod = this.paymentMethodForPaystackChannel(channel)
    sale.customerFingerprint = sale.customerFingerprint || customerFingerprint
    sale.customerName = payerName || sale.customerName
    sale.customerPhone = payerPhone || sale.customerPhone
    sale.customerUserId = payer?._id || sale.customerUserId
    sale.payerPaystackEmail = payerPaystackEmail
    sale.capReservationDay = capReservationDay
    sale.capReservationAmount = amount
    sale.capReservationStatus = 'active'

    try {
      await attempt.save()
      await sale.save()
      const paystackSession = await this.paystackService.initializeTransaction({
        email: payerPaystackEmail,
        amount: amountKobo,
        reference: paystackReference,
        callbackUrl,
        subaccount: merchant.paystackSubaccountCode,
        transactionCharge: firespotChargeKobo(amount),
        bearer: 'subaccount',
        channels: channel ? [channel] : undefined,
        metadata: {
          merchantId,
          saleId: String(sale._id),
          serialNumber: sale.serialNumber,
          fsReference: sale.reference,
          payerUserId: payer?._id?.toString(),
          payerPhone,
        },
      })

      attempt.status = 'pending'
      attempt.authorizationUrl = paystackSession.authorizationUrl
      attempt.accessCode = paystackSession.accessCode
      sale.paystackAttemptStatus = 'pending'
      await Promise.all([attempt.save(), sale.save()])

      this.eventsGateway.server
        .to(merchantId)
        .to(`sale-${String(sale._id)}`)
        .emit('payment.processing', sale)

      return {
        sale,
        authorizationUrl: paystackSession.authorizationUrl,
        accessCode: paystackSession.accessCode,
        paystackReference,
      }
    } catch (error) {
      const released = await this.paystackPaymentAttemptModel
        .findOneAndUpdate(
          {
            _id: attempt._id,
            capReservationStatus: 'active',
          },
          {
            $set: {
              status: 'failed',
              capReservationStatus: 'released',
            },
          },
          { returnDocument: 'after' },
        )
        .exec()
        .catch(() => null)
      if (released || attempt.isNew) {
        await this.releasePaystackDailyCap(
          merchant._id,
          capReservationDay,
          amount,
        ).catch(() => undefined)
      }

      sale.paystackAttemptStatus = 'failed'
      sale.capReservationStatus = 'released'
      if (cancelSaleOnFailure) {
        sale.status = 'CANCELLED'
        sale.cancelledBy = 'customer'
      } else {
        sale.paymentRail = undefined
        sale.paystackReference = undefined
      }
      await sale.save().catch(() => undefined)
      throw error
    }
  }

  private async releaseFailedPaystackAttempt(
    attempt: PaystackPaymentAttemptDocument,
    status: string,
  ): Promise<void> {
    const released = await this.paystackPaymentAttemptModel
      .findOneAndUpdate(
        {
          _id: attempt._id,
          capReservationStatus: 'active',
        },
        {
          $set: {
            status: status === 'abandoned' ? 'abandoned' : 'failed',
            capReservationStatus: 'released',
            verifiedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec()
    if (!released) return

    await this.releasePaystackDailyCap(
      released.merchantId,
      released.capReservationDay,
      released.capReservationAmount,
    )
  }

  private async markPaystackAttemptConfirmed(
    attempt: PaystackPaymentAttemptDocument,
  ): Promise<void> {
    const confirmed = await this.paystackPaymentAttemptModel
      .findOneAndUpdate(
        {
          _id: attempt._id,
          capReservationStatus: 'active',
        },
        {
          $set: {
            status: 'success',
            capReservationStatus: 'confirmed',
            verifiedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec()
    if (!confirmed) return

    await this.releasePaystackDailyCap(
      confirmed.merchantId,
      confirmed.capReservationDay,
      confirmed.capReservationAmount,
    )
  }

  async reconcilePaystackSale(
    saleId: string,
    dto: ReconcilePaystackSaleDto,
    payerUserId?: string,
  ) {
    if (!Types.ObjectId.isValid(saleId)) {
      throw new NotFoundException('Sale not found')
    }
    const sale = await this.saleModel
      .findOne({
        _id: new Types.ObjectId(saleId),
        serialNumber: dto.serialNumber.trim().toUpperCase(),
      })
      .exec()
    if (!sale) throw new NotFoundException('Sale not found')
    if (sale.status === 'CONFIRMED') return sale
    if (sale.status !== 'PENDING' || sale.paymentRail !== 'paystack') {
      throw new UnprocessableEntityException(
        'This sale has no active Paystack payment.',
      )
    }
    if (
      sale.customerUserId &&
      payerUserId &&
      String(sale.customerUserId) !== payerUserId
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }
    const isAuthenticatedOwner = Boolean(
      sale.customerUserId &&
      payerUserId &&
      String(sale.customerUserId) === payerUserId,
    )
    if (
      !isAuthenticatedOwner &&
      sale.customerFingerprint &&
      sale.customerFingerprint !== dto.customerFingerprint
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }

    const attempt = await this.paystackPaymentAttemptModel
      .findOne({
        saleId: sale._id,
        status: { $in: ['initializing', 'pending'] },
      })
      .sort({ createdAt: -1 })
      .exec()
    if (!attempt) {
      throw new UnprocessableEntityException(
        'No active Paystack payment was found.',
      )
    }

    const verification = await this.paystackService.verifyTransaction(
      attempt.reference,
    )
    if (verification.status === 'success') {
      return this.confirmPaystackSale(attempt.reference, {
        status: verification.status,
        reference: verification.reference,
        amount: verification.amount,
        channel: verification.channel,
        currency: verification.currency,
        fees: verification.fees,
        domain: verification.domain,
        paid_at: verification.paidAt,
        authorization: verification.authorizationCode
          ? {
              authorization_code: verification.authorizationCode,
              brand: verification.authorizationDetails?.brand,
              last4: verification.authorizationDetails?.last4,
              bank: verification.authorizationDetails?.bank,
              card_type: verification.authorizationDetails?.cardType,
              reusable: verification.authorizationDetails?.reusable,
              exp_month: verification.authorizationDetails?.expMonth,
              exp_year: verification.authorizationDetails?.expYear,
              signature: verification.authorizationDetails?.signature,
            }
          : undefined,
      })
    }

    if (new Set(['failed', 'abandoned', 'reversed']).has(verification.status)) {
      await this.releaseFailedPaystackAttempt(attempt, verification.status)
      sale.paymentRail = undefined
      sale.paystackReference = undefined
      sale.paystackAttemptStatus =
        verification.status === 'abandoned' ? 'abandoned' : 'failed'
      sale.capReservationStatus = 'released'
      await sale.save()
    }

    return sale
  }

  async confirmPaystackSale(
    paystackReference: string,
    webhookData: any,
  ): Promise<Sale | null> {
    const attempt = await this.paystackPaymentAttemptModel
      .findOne({ reference: paystackReference })
      .exec()
    const sale = attempt
      ? await this.saleModel.findById(attempt.saleId).exec()
      : await this.saleModel.findOne({ paystackReference }).exec()

    if (!sale) {
      this.logger.error(
        `confirmPaystackSale: Sale not found for reference ${paystackReference}`,
      )
      return null
    }

    if (sale.status === 'CONFIRMED') {
      if (attempt) await this.markPaystackAttemptConfirmed(attempt)
      this.logger.log(`confirmPaystackSale: Sale ${sale._id} already confirmed`)
      return sale
    }

    const expectedKobo = Math.round((sale.amount || 0) * 100)
    const validation = validatePaystackPaidValue(webhookData, {
      reference: paystackReference,
      amountKobo: expectedKobo,
    })
    if (validation.valid === false) {
      this.logger.error(
        `confirmPaystackSale: Invalid verified payment for ${paystackReference}. Expected NGN kobo: ${expectedKobo}, paid: ${webhookData?.amount}, paid reference: ${webhookData?.reference}, currency: ${webhookData?.currency}, status: ${webhookData?.status}, reason: ${validation.reason}`,
      )
      return null
    }

    const actualPaystackFeeNaira =
      typeof webhookData?.fees === 'number' && Number.isFinite(webhookData.fees)
        ? webhookData.fees / 100
        : undefined
    const breakdown = splitBreakdown(sale.amount || 0, actualPaystackFeeNaira)
    const channel = webhookData?.channel || sale.channel || 'online'

    const paymentMethod = this.paymentMethodForPaystackChannel(channel)
    const paidAt = webhookData?.paid_at
      ? new Date(webhookData.paid_at)
      : new Date()
    const authData =
      webhookData?.authorization || webhookData?.authorizationDetails
    const paystackAuthorizationDetails =
      authData &&
      (channel === 'card' ||
        authData.channel === 'card' ||
        authData.authorization_code ||
        authData.authorizationCode)
        ? {
            authorizationCode:
              authData.authorization_code || authData.authorizationCode,
            brand: authData.brand,
            last4: authData.last4,
            expMonth: authData.exp_month || authData.expMonth,
            expYear: authData.exp_year || authData.expYear,
            bank: authData.bank,
            cardType: authData.card_type || authData.cardType,
            reusable: authData.reusable === true,
            signature: authData.signature,
          }
        : sale.paystackAuthorizationDetails

    const confirmedSale = await this.saleModel
      .findOneAndUpdate(
        { _id: sale._id, status: 'PENDING' },
        {
          $set: {
            status: 'CONFIRMED',
            recordedAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
            grossAmount: breakdown.gross,
            paystackFee: breakdown.paystackFee,
            paystackCurrency: webhookData.currency,
            paystackDomain: webhookData.domain,
            firespotFee: breakdown.firespotFee,
            netAmount: breakdown.net,
            channel,
            paymentMethod,
            settlementStatus: 'pending',
            paymentRail: 'paystack',
            paystackReference,
            paystackTransactionId:
              typeof webhookData?.id === 'number' ? webhookData.id : undefined,
            paystackAttemptStatus: 'success',
            paystackAuthorizationDetails,
            isPaidInFull: true,
            amountPaid: breakdown.gross,
            totalDue: breakdown.gross,
            balanceOwed: 0,
            repayments: [
              {
                amount: breakdown.gross,
                paymentMethod,
                recordedAt: Number.isNaN(paidAt.getTime())
                  ? new Date()
                  : paidAt,
              },
            ],
            capReservationStatus: 'confirmed',
          },
        },
        { returnDocument: 'after' },
      )
      .exec()

    if (!confirmedSale) {
      return this.saleModel.findById(sale._id).exec()
    }

    const releaseReservation = attempt
      ? this.markPaystackAttemptConfirmed(attempt)
      : this.releasePaystackDailyCap(
          confirmedSale.merchantId,
          confirmedSale.capReservationDay,
          confirmedSale.capReservationAmount,
        )
    await releaseReservation.catch((error) =>
      this.logger.error(
        `Could not release confirmed cap reservation ${paystackReference}: ${error}`,
      ),
    )

    if (confirmedSale.customerUserId && !confirmedSale.customerId) {
      const relationship = await this.customersService.findOrCreateForUser(
        confirmedSale.merchantId,
        confirmedSale.customerUserId,
      )
      if (relationship?._id) {
        confirmedSale.customerId = relationship._id as Types.ObjectId
        await confirmedSale.save()
      }
    }

    this.evaluateReferralVolume(confirmedSale.merchantId)
    this.emitSaleEvent('sale.confirmed', confirmedSale)

    this.logger.log(
      `Paystack sale ${confirmedSale._id} confirmed via webhook. Gross: ₦${breakdown.gross}, Net: ₦${breakdown.net}`,
    )

    return confirmedSale
  }

  async createManualSale(
    merchantId: string,
    dto: RecordSaleDto,
  ): Promise<Sale> {
    const description = this.normalizeDescription(dto.description)
    const customer = dto.customerId
      ? await this.requireMerchantRelationship(merchantId, dto.customerId)
      : undefined
    const customerUserId =
      customer?.userId ??
      (customer ? await this.resolveCustomerUserId(customer._id) : undefined)
    const amounts = this.normalizeRecordedAmounts(dto, !!customerUserId)

    let targetBankName = dto.targetBankName

    // Default to primary bank for manual records if it's a bank transfer
    if (!targetBankName && dto.paymentMethod === 'Bank Transfer') {
      const merchant = await this.userModel.findById(merchantId).exec()
      if (
        merchant &&
        merchant.bankAccounts &&
        merchant.bankAccounts.length > 0
      ) {
        const primaryBank =
          merchant.bankAccounts.find((b) => b.isPrimary) ||
          merchant.bankAccounts[0]
        targetBankName = primaryBank.bankName
      }
    }

    // Find the merchant's first activated QR kit to attribute this manual sale to
    const firstKit = await this.qrKitModel
      .findOne({
        merchantId: new Types.ObjectId(merchantId),
        activationStatus: 'activated',
      })
      .sort({ createdAt: 1 })
      .exec()

    // Link a merchant-selected customer to their Firespot account so this
    // recorded sale appears in the customer's Activity.
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = new this.saleModel({
      merchantId: merchantObjectId,
      amount: amounts.total,
      description,
      paymentMethod: dto.paymentMethod || 'Other',
      targetBankName,
      status: !amounts.isPaidInFull ? 'OUTSTANDING' : 'CONFIRMED',
      recordedAt: new Date(),
      customerType: 'New', // Default for manual as per request
      source: 'Manual',
      reference: generateReference('SL-', 12),
      serialNumber: firstKit?.serialNumber,
      qrKitName: firstKit?.name || firstKit?.serialNumber,
      isPaidInFull: amounts.isPaidInFull,
      amountPaid: amounts.amountPaid,
      totalDue: amounts.total,
      balanceOwed: amounts.balanceOwed,
      customerId: customer?._id,
      customerUserId,
      items: dto.items || [],
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      repayments:
        amounts.amountPaid > 0
          ? [
              {
                amount: amounts.amountPaid,
                paymentMethod: dto.paymentMethod || 'Other',
                recordedAt: new Date(),
              },
            ]
          : [],
    })

    await sale.save()
    return sale.populate(saleCustomerPopulate())
  }

  async getSales(merchantId: string, query: SalesQueryDto) {
    const {
      status,
      startDate,
      endDate,
      search,
      page = '1',
      limit = '10',
      mode,
      paymentMethod,
      qrKitName,
      location,
      customerId,
    } = query
    const skip = (Number(page) - 1) * Number(limit)
    const merchantObjectId = new Types.ObjectId(merchantId)
    const filter: any = { merchantId: merchantObjectId }
    const normalizedStatus = status?.toUpperCase()
    const isArchiveView =
      normalizedStatus === 'ARCHIVED' || normalizedStatus === 'CANCELLED'

    if (!isArchiveView) {
      filter.isArchived = { $ne: true }
    }

    if (customerId) {
      const relationship = await this.requireMerchantRelationship(
        merchantId,
        customerId,
      )
      const identityId =
        relationship.userId ??
        (await this.resolveCustomerUserId(relationship._id))
      if (!identityId) {
        throw new BadRequestException(
          'This customer relationship has no valid identity',
        )
      }
      filter.customerUserId = identityId
    }

    if (status && status !== 'ALL') {
      const upperStatus = status.toUpperCase()
      if (upperStatus === 'PAID' || upperStatus === 'CONFIRMED') {
        filter.status = 'CONFIRMED'
      } else if (upperStatus === 'RECORDED') {
        filter.status = { $in: ['CONFIRMED', 'OUTSTANDING'] }
      } else if (upperStatus === 'UNCONFIRMED' || upperStatus === 'PENDING') {
        filter.status = 'PENDING'
        filter.paymentRail = { $ne: 'paystack' }
      } else if (upperStatus === 'ARCHIVED' || upperStatus === 'CANCELLED') {
        filter.$or = [
          { isArchived: true },
          { status: 'CANCELLED' },
          { status: 'ARCHIVED' },
        ]
      } else if (upperStatus === 'OWING' || upperStatus === 'OUTSTANDING') {
        filter.status = 'OUTSTANDING'
      } else {
        filter.status = status
      }
    }

    if (mode === 'recorded') {
      filter.isCollection = { $ne: true }
    } else if (mode === 'collected') {
      filter.isCollection = true
    }

    if (paymentMethod && paymentMethod !== 'ALL') {
      filter.paymentMethod = paymentMethod
    }

    if (qrKitName && qrKitName !== 'ALL') {
      filter.qrKitName = qrKitName
    }

    if (location && location !== 'ALL') {
      filter.location = location
    }

    if (search) {
      filter.$or = [
        { description: { $regex: search, $options: 'i' } },
        { paymentMethod: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } },
        { targetBankName: { $regex: search, $options: 'i' } },
        { sourceBankName: { $regex: search, $options: 'i' } },
      ]
    }

    if (startDate || endDate) {
      filter.createdAt = {}
      if (startDate) {
        filter.createdAt.$gte = new Date(startDate)
      }
      if (endDate) {
        filter.createdAt.$lte = new Date(endDate)
      }
    }

    const [sales, total] = await Promise.all([
      this.saleModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
        .populate(saleCustomerPopulate())
        .exec(),
      this.saleModel.countDocuments(filter).exec(),
    ])

    return {
      data: sales,
      meta: {
        total,
        page: Number(page),
        lastPage: Math.ceil(total / Number(limit)) || 1,
      },
    }
  }

  /**
   * Public, unauthenticated sale view for the customer pay page
   * (/pay/:serial?saleId=...). Exposes only the fields the payer needs —
   * never the merchant's phone number or bank account list.
   */
  async getPublicSaleById(saleId: string, serialNumber?: string) {
    if (!mongoose.isValidObjectId(saleId) || !serialNumber?.trim()) {
      throw new NotFoundException('Sale not found')
    }

    const sale = await this.saleModel
      .findOne({
        _id: saleId,
        serialNumber: serialNumber.trim().toUpperCase(),
      })
      .select('+paystackAuthorizationDetails.authorizationCode')
      .populate(
        'merchantId',
        'businessName merchantSlug businessImageUrl profilePhotoUrl',
      )
      .exec()

    if (!sale) {
      throw new NotFoundException('Sale not found')
    }

    const merchant = sale.merchantId as any
    const isExpired = this.isSaleExpired(sale)
    const expiresAt = this.collectionDay(
      (sale as any).createdAt || new Date(),
    ).endOfDay.toISOString()

    return {
      id: sale._id,
      status: sale.status,
      isExpired,
      expiresAt,
      amount: sale.amount,
      items: (sale.items || []).map((item: any) => ({
        productName: item.productName,
        productDescription: item.productDescription,
        productImageUrl: item.productImageUrl,
        price: item.price,
        quantity: item.quantity,
        selectedVariant: item.selectedVariant,
      })),
      location: sale.location,
      createdAt: (sale as any).createdAt,
      recordedAt: sale.recordedAt,
      reference: sale.reference,
      receiptUrl: sale.receiptUrl,
      customerMarkedPaidAt: sale.customerMarkedPaidAt,
      cancelledBy: sale.cancelledBy,
      isCopied: sale.isCopied,
      targetBankName: sale.targetBankName,
      // Account numbers are obtained through the authenticated QR endpoint.
      targetAccountNumber: undefined,
      sourceBankName: sale.sourceBankName,
      paymentMethod: sale.paymentMethod,
      paymentRail: sale.paymentRail,
      paystackAttemptStatus: sale.paystackAttemptStatus,
      channel: sale.channel,
      description: sale.description,
      serialNumber: sale.serialNumber,
      canSaveCard: Boolean(
        sale.channel === 'card' &&
          sale.paystackAuthorizationDetails?.reusable &&
          sale.paystackAuthorizationDetails?.authorizationCode,
      ),
      cardDetails:
        sale.channel === 'card' && sale.paystackAuthorizationDetails?.reusable
          ? {
              brand: sale.paystackAuthorizationDetails.brand,
              last4: sale.paystackAuthorizationDetails.last4,
              bank: sale.paystackAuthorizationDetails.bank,
              cardType: sale.paystackAuthorizationDetails.cardType,
            }
          : undefined,
      merchant: merchant
        ? {
            businessName: merchant.businessName,
            merchantSlug: merchant.merchantSlug,
            businessImageUrl:
              merchant.businessImageUrl || merchant.profilePhotoUrl,
          }
        : null,
    }
  }

  async getSaleById(merchantId: string, saleId: string): Promise<Sale> {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = await this.saleModel
      .findOne({ _id: saleId, merchantId: merchantObjectId })
      .populate(saleCustomerPopulate())
      .exec()

    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    return sale
  }
  private calculateDateRange(query: SalesQueryDto): {
    startDate: Date | null
    endDate: Date | null
  } {
    const now = new Date()
    const preset = query.preset || 'today'

    switch (preset) {
      case 'all_time':
        return { startDate: null, endDate: null }
      case 'today': {
        const startOfDay = new Date(now)
        startOfDay.setHours(0, 0, 0, 0)
        return { startDate: startOfDay, endDate: now }
      }
      case 'this_week': {
        const startOfWeek = new Date(now)
        startOfWeek.setDate(now.getDate() - now.getDay())
        startOfWeek.setHours(0, 0, 0, 0)
        return { startDate: startOfWeek, endDate: now }
      }
      case 'last_7_days': {
        const last7 = new Date(now)
        last7.setDate(now.getDate() - 7)
        last7.setHours(0, 0, 0, 0)
        return { startDate: last7, endDate: now }
      }
      case 'last_30_days': {
        const last30 = new Date(now)
        last30.setDate(now.getDate() - 30)
        last30.setHours(0, 0, 0, 0)
        return { startDate: last30, endDate: now }
      }
      case 'last_90_days': {
        const last90 = new Date(now)
        last90.setDate(now.getDate() - 90)
        last90.setHours(0, 0, 0, 0)
        return { startDate: last90, endDate: now }
      }
      case 'custom': {
        return {
          startDate: query.startDate ? new Date(query.startDate) : null,
          endDate: query.endDate ? new Date(query.endDate) : null,
        }
      }
      default:
        return { startDate: null, endDate: null }
    }
  }

  async getSalesStats(merchantId: string, query?: SalesQueryDto) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const dateRange = this.calculateDateRange(query || {})
    const pendingFilter: any = {
      merchantId: merchantObjectId,
      status: 'PENDING',
      isArchived: { $ne: true },
      paymentRail: { $ne: 'paystack' },
    }
    if (query?.mode === 'recorded') {
      pendingFilter.isCollection = { $ne: true }
    } else if (query?.mode === 'collected') {
      pendingFilter.isCollection = true
    }
    if (dateRange.startDate) {
      pendingFilter.createdAt = {
        $gte: dateRange.startDate,
        $lte: dateRange.endDate || new Date(),
      }
    }
    const [pendingSummary] = await this.saleModel
      .aggregate([
        { $match: pendingFilter },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: { $ifNull: ['$amount', 0] } },
          },
        },
      ])
      .exec()
    const pendingCount = pendingSummary?.count || 0
    const pendingSalesAmount = pendingSummary?.amount || 0

    // Helper to get actual recorded money from a sale
    const getSaleRecordedAmount = (sale: any) => {
      if (sale.status === 'CONFIRMED') {
        return sale.amountPaid !== undefined && sale.amountPaid !== null
          ? sale.amountPaid
          : sale.amount || 0
      }
      if (sale.status === 'OUTSTANDING') {
        return sale.amountPaid || 0
      }
      return 0
    }

    const filter: Record<string, any> = {
      merchantId: merchantObjectId,
      status: { $in: ['CONFIRMED', 'OUTSTANDING'] },
      isArchived: { $ne: true },
    }
    if (query?.mode === 'recorded') {
      filter.isCollection = { $ne: true }
    } else if (query?.mode === 'collected') {
      filter.isCollection = true
    }

    if (query?.paymentMethod && query.paymentMethod !== 'ALL') {
      filter.paymentMethod = query.paymentMethod
    }

    if (query?.qrKitName && query.qrKitName !== 'ALL') {
      filter.qrKitName = query.qrKitName
    }

    if (query?.location && query.location !== 'ALL') {
      filter.location = query.location
    }

    if (dateRange.startDate) {
      const end = dateRange.endDate || new Date()
      filter.$or = [
        { recordedAt: { $gte: dateRange.startDate, $lte: end } },
        {
          recordedAt: { $exists: false },
          createdAt: { $gte: dateRange.startDate, $lte: end },
        },
      ]
    }

    const filteredConfirmed = await this.saleModel
      .find(filter)
      .select('amount amountPaid status recordedAt createdAt')
      .lean()

    const totalConfirmedFilter: any = {
      merchantId: merchantObjectId,
      status: { $in: ['CONFIRMED', 'OUTSTANDING'] },
      isArchived: { $ne: true },
    }
    if (query?.mode === 'recorded') {
      totalConfirmedFilter.isCollection = { $ne: true }
    } else if (query?.mode === 'collected') {
      totalConfirmedFilter.isCollection = true
    }
    const totalConfirmed = await this.saleModel
      .find(totalConfirmedFilter)
      .select('amount amountPaid status')
      .lean()

    const statsAmount = filteredConfirmed.reduce(
      (sum, sale) => sum + getSaleRecordedAmount(sale),
      0,
    )
    const totalSalesAmount = totalConfirmed.reduce(
      (sum, sale) => sum + getSaleRecordedAmount(sale),
      0,
    )

    const preset = query?.preset || 'today'
    const trend = this.calculateTrendData(
      filteredConfirmed,
      preset,
      dateRange.startDate,
      dateRange.endDate,
    )

    const response: any = {
      pendingSalesCount: pendingCount,
      pendingSalesAmount,
      todaySalesCount: filteredConfirmed.filter(
        (s) => getSaleRecordedAmount(s) > 0 || s.status === 'CONFIRMED',
      ).length,
      todaySalesAmount: statsAmount,
      totalSalesAmount,
      trend,
    }

    if (preset !== 'all_time' && dateRange.startDate) {
      let previousStatsAmount = 0
      let previousPeriodLabel = 'yesterday'

      const end = dateRange.endDate || new Date()
      const diffMs = end.getTime() - dateRange.startDate.getTime()
      const prevEnd = new Date(dateRange.startDate.getTime() - 1)
      const prevStart = new Date(prevEnd.getTime() - diffMs)

      const prevFilter: any = {
        merchantId,
        status: { $in: ['CONFIRMED', 'OUTSTANDING'] },
        isArchived: { $ne: true },
      }
      prevFilter.createdAt = { $gte: prevStart, $lte: prevEnd }

      const prevSales = await this.saleModel
        .find(prevFilter)
        .select('amount amountPaid status')
        .lean()
      previousStatsAmount = prevSales.reduce(
        (sum, sale) => sum + getSaleRecordedAmount(sale),
        0,
      )

      if (preset === 'today') previousPeriodLabel = 'yesterday'
      else if (preset === 'this_week') previousPeriodLabel = 'last week'
      else if (preset === 'last_7_days') previousPeriodLabel = 'previous 7 days'
      else if (preset === 'last_30_days')
        previousPeriodLabel = 'previous 30 days'
      else if (preset === 'last_90_days')
        previousPeriodLabel = 'previous 90 days'
      else if (preset === 'custom') previousPeriodLabel = 'previous period'

      let percentageChange = 0
      if (previousStatsAmount === 0) {
        if (statsAmount > 0) percentageChange = 100
      } else {
        percentageChange = Math.round(
          ((statsAmount - previousStatsAmount) / previousStatsAmount) * 100,
        )
      }

      response.percentageChange = percentageChange
      response.previousPeriodLabel = previousPeriodLabel
    }

    return response
  }

  private oneTapRecordPayload(sale: SaleDocument): RecordSaleDto {
    this.assertMerchantCanRecordSale(sale)
    const amount = this.roundMoney(Number(sale.amount))
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException(
        'This sale needs a valid amount before it can be confirmed',
      )
    }

    const description = this.normalizeDescription(sale.description)
    const supportedMethods = ['Bank Transfer', 'Cash', 'POS', 'Other']
    const existingMethod = sale.paymentMethod
    const paymentMethod = supportedMethods.includes(existingMethod || '')
      ? existingMethod!
      : sale.targetBankName ||
          sale.isCollection ||
          sale.source === 'QR scan' ||
          sale.source === 'Link shared'
        ? 'Bank Transfer'
        : 'Other'

    return {
      amount,
      description,
      paymentMethod,
      targetBankName: sale.targetBankName,
      isPaidInFull: true,
      amountPaid: amount,
      totalDue: amount,
      balanceOwed: 0,
      customerId: sale.customerId?.toString(),
      items: sale.items || [],
    }
  }

  async confirmSale(merchantId: string, saleId: string) {
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: new Types.ObjectId(merchantId),
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (sale.status !== 'PENDING' || sale.isArchived) {
      throw new UnprocessableEntityException(
        'Only an active pending sale can be confirmed',
      )
    }
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'Paystack payments are confirmed automatically',
      )
    }

    return this.recordSale(merchantId, saleId, this.oneTapRecordPayload(sale))
  }

  async updateSaleCustomer(
    merchantId: string,
    saleId: string,
    customerId: string,
  ): Promise<Sale> {
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: new Types.ObjectId(merchantId),
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (sale.status !== 'PENDING' || sale.isArchived) {
      throw new UnprocessableEntityException(
        'Only an active pending sale can change customer',
      )
    }

    const customer = await this.requireMerchantRelationship(
      merchantId,
      customerId,
    )
    const customerUserId =
      customer.userId ?? (await this.resolveCustomerUserId(customer._id))

    sale.customerId = customer._id
    sale.customerUserId = customerUserId
    sale.customerName = customer.name

    const savedSale = await sale.save()
    await savedSale.populate(saleCustomerPopulate())
    this.emitSaleEvent('sale.updated', savedSale)
    return savedSale
  }

  async confirmAllSales(merchantId: string) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sales = await this.saleModel
      .find({
        merchantId: merchantObjectId,
        status: 'PENDING',
        isArchived: { $ne: true },
        paymentRail: { $ne: 'paystack' },
      })
      .sort({ createdAt: 1 })
      .exec()

    if (sales.length === 0) {
      return { confirmed: [], count: 0, totalAmount: 0 }
    }

    // Build every payload before modifying anything so an incomplete legacy
    // pending record blocks the whole operation instead of creating a partial
    // "confirm all" result.
    const pending = sales.map((sale) => ({
      sale,
      payload: this.oneTapRecordPayload(sale),
    }))
    const totalAmount = this.roundMoney(
      pending.reduce((total, item) => total + item.payload.amount, 0),
    )
    const collectionTotal = this.roundMoney(
      pending.reduce(
        (total, item) =>
          item.sale.isCollection ? total + item.payload.amount : total,
        0,
      ),
    )
    if (collectionTotal > 0) {
      await this.assertDailyCap(merchantId, collectionTotal)
    }

    const confirmed: Sale[] = []
    for (const item of pending) {
      confirmed.push(
        await this.recordSale(
          merchantId,
          item.sale._id.toString(),
          item.payload,
          true,
        ),
      )
    }

    return {
      confirmed,
      count: confirmed.length,
      totalAmount,
    }
  }

  async recordSale(
    merchantId: string,
    saleId: string,
    dto: RecordSaleDto,
    skipDailyCap = false,
  ) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: merchantObjectId,
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'Only a pending sale can be recorded',
      )
    }
    this.assertMerchantCanRecordSale(sale)
    if (sale.isArchived) {
      throw new UnprocessableEntityException(
        'An archived sale cannot be recorded',
      )
    }

    const description = this.normalizeDescription(dto.description)
    const selectedCustomerId = dto.customerId || sale.customerId
    let customer = selectedCustomerId
      ? await this.requireMerchantRelationship(merchantId, selectedCustomerId)
      : undefined
    if (!customer && sale.customerUserId) {
      customer = await this.customersService.findOrCreateForUser(
        merchantId,
        sale.customerUserId,
      )
    }
    const customerUserId =
      customer?.userId ??
      (customer ? await this.resolveCustomerUserId(customer._id) : undefined)
    const amounts = this.normalizeRecordedAmounts(dto, !!customerUserId)

    // Only collection-originated sales consume collection allowance. A
    // merchant can record ordinary sales without a plan or daily ceiling.
    if (!skipDailyCap && sale.isCollection && amounts.amountPaid > 0) {
      await this.assertDailyCap(merchantId, amounts.amountPaid)
    }

    sale.status = amounts.isPaidInFull ? 'CONFIRMED' : 'OUTSTANDING'
    sale.amount = amounts.total
    sale.description = description
    sale.paymentMethod = dto.paymentMethod || 'Other'
    if (sale.paymentMethod === 'Bank Transfer') {
      sale.paymentRail = 'manual_transfer'
    }
    sale.recordedAt = new Date()
    sale.isPaidInFull = amounts.isPaidInFull
    sale.amountPaid = amounts.amountPaid
    sale.totalDue = amounts.total
    sale.balanceOwed = amounts.balanceOwed
    sale.dueDate =
      !amounts.isPaidInFull && dto.dueDate ? new Date(dto.dueDate) : undefined
    if (dto.items) sale.items = dto.items

    if (amounts.amountPaid > 0) {
      sale.repayments = [
        {
          amount: amounts.amountPaid,
          paymentMethod: dto.paymentMethod || 'Other',
          recordedAt: new Date(),
        },
      ]
    } else {
      sale.repayments = []
    }

    // If no QR kit is linked (e.g., manual entry confirmed later or link share), attribute to first kit
    if (!sale.serialNumber) {
      const firstKit = await this.qrKitModel
        .findOne({
          merchantId: new Types.ObjectId(merchantId),
          activationStatus: 'activated',
        })
        .sort({ createdAt: 1 })
        .exec()

      if (firstKit) {
        sale.serialNumber = firstKit.serialNumber
        sale.qrKitName = firstKit.name || firstKit.serialNumber
      }
    }

    // Persist a customer selected at confirm time, and link them to their
    // Firespot account if the sale isn't already linked (covers collect sales
    // and customer selection during the confirm step).
    if (customer) sale.customerId = customer._id
    if (customerUserId) sale.customerUserId = customerUserId

    const savedSale = await this.savePendingTransition(sale, {
      isArchived: { $ne: true },
    })
    if (savedSale.isCollection) {
      this.evaluateReferralVolume(savedSale.merchantId)
    }
    this.emitSaleEvent('sale.confirmed', savedSale)
    return savedSale
  }

  async cancelSale(merchantId: string, saleId: string) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: merchantObjectId,
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }

    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'Only a pending sale can be cancelled',
      )
    }
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'A Paystack payment must finish verification before it can be cancelled.',
      )
    }

    sale.status = 'CANCELLED'
    sale.cancelledBy = 'merchant'
    const savedSale = await this.savePendingTransition(sale)
    this.emitSaleEvent('sale.cancelled', savedSale)
    return savedSale
  }

  async cancelSaleAsCustomer(saleId: string, serialNumber: string) {
    if (!mongoose.isValidObjectId(saleId)) {
      throw new NotFoundException('Sale not found')
    }

    const sale = await this.saleModel.findOne({
      _id: saleId,
      serialNumber: serialNumber.trim().toUpperCase(),
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (sale.status === 'CANCELLED') {
      return sale
    }
    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'This transaction can no longer be cancelled',
      )
    }
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'A Paystack payment must finish verification before it can be cancelled.',
      )
    }
    if (sale.receiptUrl || sale.customerMarkedPaidAt) {
      throw new UnprocessableEntityException(
        'This payment has already been submitted and can no longer be cancelled',
      )
    }

    sale.status = 'CANCELLED'
    sale.cancelledBy = 'customer'
    const savedSale = await this.savePendingTransition(sale)
    this.emitSaleEvent('sale.cancelled', savedSale)
    return savedSale
  }

  async markSalePaidByCustomer(
    saleId: string,
    serialNumber: string,
    customerFingerprint?: string,
    payerUserId?: string,
  ) {
    if (!mongoose.isValidObjectId(saleId)) {
      throw new NotFoundException('Sale not found')
    }

    const sale = await this.saleModel.findOne({
      _id: saleId,
      serialNumber: serialNumber.trim().toUpperCase(),
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    this.assertPayerIsNotMerchant(sale.merchantId, payerUserId)
    if (sale.status !== 'PENDING') {
      throw new UnprocessableEntityException(
        'This transaction is no longer awaiting payment',
      )
    }
    if (this.isSaleExpired(sale)) {
      throw new UnprocessableEntityException('This sale expired at midnight.')
    }
    if (sale.paymentRail === 'paystack') {
      throw new UnprocessableEntityException(
        'This payment is being confirmed automatically by Paystack.',
      )
    }

    const normalizedFingerprint = customerFingerprint?.trim()
    let shouldSave = false
    if (
      normalizedFingerprint &&
      sale.customerFingerprint &&
      sale.customerFingerprint !== normalizedFingerprint
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }
    if (normalizedFingerprint && !sale.customerFingerprint) {
      sale.customerFingerprint = normalizedFingerprint
      shouldSave = true
    }

    await this.attachPaymentPayer(sale, payerUserId)

    const isNewExplicitDeclaration = !sale.customerMarkedPaidExplicitly
    if (!sale.customerMarkedPaidAt) {
      sale.customerMarkedPaidAt = new Date()
      shouldSave = true
    }
    if (isNewExplicitDeclaration) {
      sale.paymentRail = 'manual_transfer'
      sale.customerMarkedPaidExplicitly = true
      shouldSave = true
    }

    if (isNewExplicitDeclaration) {
      await sale.save()
      this.emitSaleEvent('payment.declared', sale)
    } else if (shouldSave) {
      await sale.save()
    }

    return sale
  }

  async editSale(merchantId: string, saleId: string, dto: EditSaleDto) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: merchantObjectId,
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }

    if (sale.status !== 'CONFIRMED') {
      throw new UnprocessableEntityException(
        'Only confirmed sales can be edited',
      )
    }

    if (
      sale.isCollection ||
      sale.paymentRail === 'paystack' ||
      sale.paystackReference
    ) {
      throw new UnprocessableEntityException(
        'Sales processed via Paystack cannot be edited',
      )
    }

    if (sale.hasBeenEdited) {
      throw new UnprocessableEntityException(
        'This sale has already been edited once',
      )
    }

    const creationTime = sale.createdAt
      ? new Date(sale.createdAt).getTime()
      : Date.now()
    const diffHours = (Date.now() - creationTime) / (1000 * 60 * 60)

    if (diffHours > 24) {
      throw new UnprocessableEntityException(
        'Sales can only be edited within 24 hours of creation',
      )
    }

    if (dto.amount !== undefined) {
      const amount = this.roundMoney(dto.amount)
      sale.amount = amount
      sale.totalDue = amount
      sale.amountPaid = amount
      sale.balanceOwed = 0
      sale.isPaidInFull = true
    }
    if (dto.description !== undefined) {
      sale.description = this.normalizeDescription(dto.description)
    }
    if (dto.paymentMethod !== undefined) sale.paymentMethod = dto.paymentMethod

    sale.hasBeenEdited = true

    return sale.save()
  }

  async archiveSale(merchantId: string, saleId: string): Promise<Sale> {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const sale = await this.saleModel.findOne({
      _id: saleId,
      merchantId: merchantObjectId,
    })
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    if (
      sale.isCollection ||
      sale.paymentRail === 'paystack' ||
      sale.paystackReference
    ) {
      throw new UnprocessableEntityException(
        'Collected sales cannot be archived',
      )
    }
    sale.isArchived = true
    return sale.save()
  }

  async archiveAllPendingSales(merchantId: string) {
    const result = await this.saleModel.updateMany(
      {
        merchantId: new Types.ObjectId(merchantId),
        status: 'PENDING',
        isArchived: { $ne: true },
        isCollection: { $ne: true },
        paymentRail: { $ne: 'paystack' },
      },
      { $set: { isArchived: true } },
    )

    return { count: result.modifiedCount || 0 }
  }

  /**
   * The customer identity a merchant's customer record points to. Outstanding
   * sales are grouped by identity, so archiving works on that, not the record.
   */
  private async requireCustomerIdentity(
    merchantId: string,
    customerId: string,
  ): Promise<Types.ObjectId> {
    const relationship = await this.requireMerchantRelationship(
      merchantId,
      customerId,
    )
    const customerUserId =
      relationship.userId ??
      (await this.resolveCustomerUserId(relationship._id))

    if (!customerUserId) {
      throw new BadRequestException(
        'This customer relationship has no valid identity',
      )
    }
    return new Types.ObjectId(customerUserId.toString())
  }

  // Paystack payments and collections settle through Firespot, so a merchant
  // cannot write them off.
  private archivableOutstandingFilter(merchantId: string) {
    return {
      merchantId: new Types.ObjectId(merchantId),
      status: 'OUTSTANDING',
      isArchived: { $ne: true },
      isCollection: { $ne: true },
      paymentRail: { $ne: 'paystack' },
    } as const
  }

  async archiveCustomerOutstandingSales(
    merchantId: string,
    customerId: string,
  ) {
    const customerUserId = await this.requireCustomerIdentity(
      merchantId,
      customerId,
    )
    const result = await this.saleModel.updateMany(
      { ...this.archivableOutstandingFilter(merchantId), customerUserId },
      { $set: { isArchived: true } },
    )

    return { count: result.modifiedCount || 0 }
  }

  /**
   * Archives several customers' outstanding sales at once. Every customer is
   * checked first, so one invalid id archives nothing.
   */
  async archiveOutstandingSalesForCustomers(
    merchantId: string,
    customerIds: string[],
  ) {
    const identities = await Promise.all(
      [...new Set(customerIds)].map((customerId) =>
        this.requireCustomerIdentity(merchantId, customerId),
      ),
    )

    const result = await this.saleModel.updateMany(
      {
        ...this.archivableOutstandingFilter(merchantId),
        customerUserId: { $in: identities },
      },
      { $set: { isArchived: true } },
    )

    return { count: result.modifiedCount || 0 }
  }

  async uploadReceipt(
    saleId: string,
    serialNumber: string,
    customerFingerprint: string,
    fileBuffer: Buffer,
    payerUserId?: string,
  ): Promise<Sale> {
    const sale = await this.requirePendingCustomerSale(
      saleId,
      serialNumber,
      customerFingerprint,
    )
    this.assertPayerIsNotMerchant(sale.merchantId, payerUserId)
    const upload = await this.cloudinaryService.uploadDocument(fileBuffer)
    sale.receiptUrl = upload.url
    sale.receiptPublicId = upload.publicId
    const savedSale = await sale.save()

    this.emitSaleEvent('receipt.uploaded', savedSale)
    return savedSale
  }

  async deleteReceipt(
    saleId: string,
    serialNumber: string,
    customerFingerprint: string,
  ): Promise<Sale> {
    const sale = await this.requirePendingCustomerSale(
      saleId,
      serialNumber,
      customerFingerprint,
    )

    if (sale.receiptPublicId) {
      await this.cloudinaryService.deleteImage(sale.receiptPublicId)
    }
    sale.receiptUrl = undefined
    sale.receiptPublicId = undefined
    if (!sale.customerMarkedPaidExplicitly) {
      // Older receipt uploads also populated customerMarkedPaidAt. Clear that
      // legacy synthetic declaration when the receipt is removed, while
      // preserving a genuine tap on "I have paid".
      sale.customerMarkedPaidAt = undefined
    }
    const savedSale = await sale.save()

    this.emitSaleEvent('receipt.deleted', savedSale)
    return savedSale
  }

  /**
   * The personal user's own activity feed: confirmed payments they made,
   * matched by the customerUserId attached when they paid. This is the
   * customer's perspective — NOT the merchant's customer ledger.
   */
  async getMyActivity(userId: string): Promise<Sale[]> {
    if (!userId || !Types.ObjectId.isValid(userId)) {
      return []
    }

    const sales = await this.saleModel
      .find({
        customerUserId: new Types.ObjectId(userId),
        status: 'CONFIRMED',
      })
      .sort({ createdAt: -1 })
      .populate(
        'merchantId',
        'businessName businessImageUrl profilePhotoUrl merchantSlug businessIndustry mainAddress verificationLevel planStatus',
      )
      .exec()

    return sales.map((sale) => this.toCustomerActivity(sale))
  }

  /** A sale as the customer's activity shows it, with a public merchant card. */
  private toCustomerActivity(sale: SaleDocument) {
    const value = sale.toObject() as any
    const merchant = value.merchantId
    if (!merchant || typeof merchant !== 'object') return value

    return {
      ...value,
      merchantId: {
        _id: merchant._id,
        businessName: merchant.businessName,
        merchantSlug: merchant.merchantSlug,
        businessImageUrl: merchant.businessImageUrl || merchant.profilePhotoUrl,
        businessIndustry: merchant.businessIndustry,
        mainAddress: merchant.mainAddress,
        // The badge shows only once the plan is verified.
        verificationLevel:
          merchant.planStatus === 'verified' ? merchant.verificationLevel : null,
      },
    }
  }

  /**
   * The customer's sales with one business for its Activity tab: paid,
   * still processing, or failed at Paystack. Sales the customer cancelled
   * themselves and outstanding balances aren't shown.
   */
  async getMyActivityWithMerchant(userId: string, merchantId: string) {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(merchantId)) {
      return { totalSpent: 0, paidCount: 0, data: [] }
    }

    const sales = await this.saleModel
      .find({
        customerUserId: new Types.ObjectId(userId),
        merchantId: new Types.ObjectId(merchantId),
        isArchived: { $ne: true },
        $or: [
          { status: { $in: ['CONFIRMED', 'PENDING'] } },
          {
            status: 'CANCELLED',
            paystackAttemptStatus: { $in: FAILED_PAYSTACK_ATTEMPTS },
          },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(CUSTOMER_MERCHANT_ACTIVITY_LIMIT)
      .populate(
        'merchantId',
        'businessName businessImageUrl profilePhotoUrl merchantSlug businessIndustry mainAddress verificationLevel planStatus',
      )
      .exec()

    const data = sales.map((sale) => {
      const value = this.toCustomerActivity(sale)
      const failed = FAILED_PAYSTACK_ATTEMPTS.includes(value.paystackAttemptStatus)
      const activityStatus =
        value.status === 'CONFIRMED'
          ? 'PAID'
          : failed
            ? 'FAILED'
            : 'PROCESSING'
      return { ...value, activityStatus }
    })
    const paid = data.filter((sale) => sale.activityStatus === 'PAID')

    return {
      totalSpent: paid.reduce(
        (sum, sale) =>
          sum + (sale.amountPaid > 0 ? sale.amountPaid : sale.amount || 0),
        0,
      ),
      paidCount: paid.length,
      data,
    }
  }

  /**
   * Attach a logged-in payer to a sale when they commit to paying (copy the
   * account). Only touches pending sales, and won't reassign a sale that is
   * already claimed by a different user.
   */
  async claimSalePayer(
    saleId: string,
    userId: string,
  ): Promise<{ success: boolean }> {
    if (!Types.ObjectId.isValid(saleId) || !Types.ObjectId.isValid(userId)) {
      return { success: false }
    }

    const userObjectId = new Types.ObjectId(userId)
    const sale = await this.saleModel
      .findOne({
        _id: new Types.ObjectId(saleId),
        status: 'PENDING',
        $or: [
          { customerUserId: { $exists: false } },
          { customerUserId: null },
          { customerUserId: userObjectId },
        ],
      })
      .exec()
    if (!sale) return { success: false }
    this.assertPayerIsNotMerchant(sale.merchantId, userId)

    const relationship = await this.customersService.findOrCreateForUser(
      sale.merchantId,
      userObjectId,
    )
    if (!relationship?.userId) return { success: false }

    sale.customerUserId = relationship.userId
    sale.customerId = relationship._id as Types.ObjectId
    sale.customerName = relationship.name
    await sale.save()

    return { success: true }
  }

  private calculateTrendData(
    sales: any[],
    preset: string,
    startDate: Date | null,
    endDate: Date | null,
  ) {
    const getRecordedAmt = (s: any) => {
      if (s.status === 'CONFIRMED')
        return s.amountPaid !== undefined && s.amountPaid !== null
          ? s.amountPaid
          : s.amount || 0
      if (s.status === 'OUTSTANDING') return s.amountPaid || 0
      return 0
    }

    const now = new Date()
    const trend: { label: string; amount: number; count: number }[] = []

    if (preset === 'today') {
      const buckets = Array.from({ length: 24 }, (_, i) => ({
        label: `${i.toString().padStart(2, '0')}:00`,
        amount: 0,
        count: 0,
      }))
      for (const sale of sales) {
        const timestamp = sale.recordedAt || sale.createdAt
        if (!timestamp) continue
        const h = new Date(timestamp).getHours()
        const recAmt = getRecordedAmt(sale)
        buckets[h].amount += recAmt
        if (recAmt > 0 || sale.status === 'CONFIRMED') {
          buckets[h].count += 1
        }
      }
      return buckets
    }

    if (!startDate || preset === 'all_time') {
      const monthsMap = new Map<string, { amount: number; count: number }>()
      for (const sale of sales) {
        const timestamp = sale.recordedAt || sale.createdAt
        if (!timestamp) continue
        const d = new Date(timestamp)
        const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`
        const curr = monthsMap.get(key) || { amount: 0, count: 0 }
        const recAmt = getRecordedAmt(sale)
        curr.amount += recAmt
        if (recAmt > 0 || sale.status === 'CONFIRMED') {
          curr.count += 1
        }
        monthsMap.set(key, curr)
      }
      const sortedKeys = Array.from(monthsMap.keys()).sort()
      for (const k of sortedKeys) {
        const dateObj = new Date(k + '-01')
        const label = dateObj.toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        })
        trend.push({
          label,
          amount: monthsMap.get(k)!.amount,
          count: monthsMap.get(k)!.count,
        })
      }
      return trend
    }

    const dayMap = new Map<string, { amount: number; count: number }>()
    let currentDate = new Date(startDate)
    const end = endDate || now

    const daysDiff = Math.ceil(
      (end.getTime() - startDate.getTime()) / (1000 * 3600 * 24),
    )

    while (currentDate <= end) {
      const dStr = currentDate.toISOString().split('T')[0]
      dayMap.set(dStr, { amount: 0, count: 0 })
      currentDate.setDate(currentDate.getDate() + 1)
    }
    const dStrNow = end.toISOString().split('T')[0]
    if (!dayMap.has(dStrNow)) {
      dayMap.set(dStrNow, { amount: 0, count: 0 })
    }

    for (const sale of sales) {
      if (!sale.createdAt) continue
      const dStr = new Date(sale.createdAt).toISOString().split('T')[0]
      if (dayMap.has(dStr)) {
        const curr = dayMap.get(dStr)!
        const recAmt = getRecordedAmt(sale)
        curr.amount += recAmt
        if (recAmt > 0 || sale.status === 'CONFIRMED') {
          curr.count += 1
        }
      }
    }

    for (const [k, v] of dayMap.entries()) {
      const dateObj = new Date(k)
      let label = dateObj.toLocaleDateString('en-US', { weekday: 'short' })
      if (daysDiff > 7) {
        label = dateObj.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })
      }
      trend.push({ label, amount: v.amount, count: v.count })
    }
    return trend
  }

  async getCustomerOutstandingSales(merchantId: string, customerId: string) {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const customer = await this.requireMerchantRelationship(
      merchantId,
      customerId,
    )
    const customerUserId =
      customer.userId ?? (await this.resolveCustomerUserId(customer._id))
    if (!customerUserId) {
      throw new BadRequestException(
        'This customer relationship has no valid identity',
      )
    }

    return this.saleModel
      .find({
        merchantId: merchantObjectId,
        customerUserId,
        status: 'OUTSTANDING',
        isArchived: { $ne: true },
      })
      .sort({ createdAt: 1, dueDate: 1 })
      .populate(saleCustomerPopulate())
      .exec()
  }

  async recordRepayment(
    merchantId: string,
    targetIdentifier: string,
    dto: RecordRepaymentDto,
  ): Promise<any> {
    const repaymentAmount = this.roundMoney(dto.amountPaid)
    if (!Number.isFinite(repaymentAmount) || repaymentAmount <= 0) {
      throw new BadRequestException(
        'Repayment amount must be greater than zero',
      )
    }

    const merchantObjectId = new Types.ObjectId(merchantId)
    let targetCustomerId: string | undefined = dto.customerId
    let targetCustomerUserId: Types.ObjectId | undefined
    let primarySale: any = null

    if (targetIdentifier && Types.ObjectId.isValid(targetIdentifier)) {
      primarySale = await this.saleModel
        .findOne({
          _id: new Types.ObjectId(targetIdentifier),
          merchantId: merchantObjectId,
        })
        .exec()
      if (!primarySale && !targetCustomerId) {
        throw new NotFoundException('Outstanding sale not found')
      }
      if (primarySale && primarySale.customerId) {
        targetCustomerId = primarySale.customerId.toString()
      }
      if (primarySale?.customerUserId) {
        targetCustomerUserId = primarySale.customerUserId as Types.ObjectId
      }
    }

    if (targetCustomerId) {
      const relationship = await this.requireMerchantRelationship(
        merchantId,
        targetCustomerId,
      )
      targetCustomerUserId =
        relationship.userId ??
        (await this.resolveCustomerUserId(relationship._id))
    } else if (targetCustomerUserId) {
      const relationship = await this.customersService.findOrCreateForUser(
        merchantId,
        targetCustomerUserId,
      )
      if (relationship) {
        targetCustomerId = relationship._id.toString()
        if (primarySale && !primarySale.customerId) {
          primarySale.customerId = relationship._id
          await primarySale.save()
        }
      }
    }

    if (!targetCustomerId || !targetCustomerUserId) {
      throw new BadRequestException(
        'This outstanding balance is not linked to a valid customer',
      )
    }

    const filter: any = {
      merchantId: merchantObjectId,
      customerUserId: targetCustomerUserId,
      status: 'OUTSTANDING',
      isArchived: { $ne: true },
    }
    const outstandingSales = await this.saleModel
      .find(filter)
      .sort({ createdAt: 1, dueDate: 1 })
      .exec()

    const totalOutstanding = this.roundMoney(
      outstandingSales.reduce((sum, sale) => {
        const balance =
          sale.balanceOwed !== undefined && sale.balanceOwed !== null
            ? sale.balanceOwed
            : sale.amount
              ? Math.max(0, sale.amount - (sale.amountPaid || 0))
              : 0
        return sum + balance
      }, 0),
    )

    if (totalOutstanding <= 0) {
      throw new BadRequestException('This customer has no outstanding balance')
    }
    if (repaymentAmount > totalOutstanding) {
      throw new BadRequestException(
        'Repayment cannot exceed the outstanding balance',
      )
    }

    let remainingRepayment = repaymentAmount
    const updatedSales: any[] = []

    for (const sale of outstandingSales) {
      if (remainingRepayment <= 0) break

      const currentBalance =
        sale.balanceOwed !== undefined && sale.balanceOwed !== null
          ? sale.balanceOwed
          : sale.amount
            ? Math.max(0, sale.amount - (sale.amountPaid || 0))
            : 0

      if (currentBalance <= 0) continue

      const allocated = this.roundMoney(
        Math.min(remainingRepayment, currentBalance),
      )
      const newAmountPaid = this.roundMoney((sale.amountPaid || 0) + allocated)
      const newBalanceOwed = this.roundMoney(currentBalance - allocated)
      const isPaidInFull = newBalanceOwed <= 0

      sale.amountPaid = newAmountPaid
      sale.balanceOwed = newBalanceOwed
      sale.totalDue = sale.totalDue || sale.amount
      sale.isPaidInFull = isPaidInFull
      sale.status = isPaidInFull ? 'CONFIRMED' : 'OUTSTANDING'
      if (dto.paymentMethod) {
        sale.paymentMethod = dto.paymentMethod
      }

      if (!sale.repayments) {
        sale.repayments = []
      }
      const prevPaid = newAmountPaid - allocated
      if (prevPaid > 0 && sale.repayments.length === 0) {
        sale.repayments.push({
          amount: prevPaid,
          paymentMethod: sale.paymentMethod || 'Other',
          recordedAt: sale.recordedAt || sale.createdAt || new Date(),
        })
      }
      sale.repayments.push({
        amount: allocated,
        paymentMethod: dto.paymentMethod || 'Other',
        recordedAt: new Date(),
      })

      if (!sale.customerUserId && sale.customerId) {
        const linkedUserId = await this.resolveCustomerUserId(sale.customerId)
        if (linkedUserId) sale.customerUserId = linkedUserId
      }

      await sale.save()
      await sale.populate(saleCustomerPopulate())
      updatedSales.push(sale)

      remainingRepayment = this.roundMoney(remainingRepayment - allocated)

      if (sale.merchantId) {
        this.eventsGateway.server
          .to(sale.merchantId.toString())
          .emit('sale.updated', sale)
      }
    }

    const remainingDebts = await this.saleModel
      .find({
        merchantId: merchantObjectId,
        customerUserId: targetCustomerUserId,
        status: 'OUTSTANDING',
        isArchived: { $ne: true },
      })
      .exec()

    const totalRemainingBalance = this.roundMoney(
      remainingDebts.reduce((sum, sale) => {
        const balance =
          sale.balanceOwed !== undefined && sale.balanceOwed !== null
            ? sale.balanceOwed
            : Math.max(
                0,
                (sale.totalDue || sale.amount || 0) - (sale.amountPaid || 0),
              )
        return sum + balance
      }, 0),
    )

    if (updatedSales.some((sale) => sale.isCollection)) {
      this.evaluateReferralVolume(merchantObjectId)
    }

    const updatedPrimarySale = primarySale
      ? updatedSales.find(
          (sale) => sale._id?.toString() === primarySale._id?.toString(),
        )
      : undefined
    // `primarySale` was fetched before the waterfall updates and is therefore
    // stale. Prefer the updated, populated document returned by the repayment
    // pass so callers immediately receive the new balance and customer data.
    const resultSale =
      updatedPrimarySale || updatedSales[0] || primarySale || {}
    const resObj =
      typeof (resultSale as any).toObject === 'function'
        ? (resultSale as any).toObject()
        : resultSale

    return {
      ...resObj,
      waterfall: {
        amountPaid: repaymentAmount,
        totalRemainingBalance,
        affectedSales: updatedSales,
      },
    }
  }

  async getOutstandingSummary(merchantId: string) {
    const merchantObjectId = new Types.ObjectId(merchantId)

    const owingSales = await this.saleModel
      .find({
        merchantId: merchantObjectId,
        status: 'OUTSTANDING',
        isArchived: { $ne: true },
        customerUserId: { $exists: true, $ne: null },
        customerId: { $exists: true, $ne: null },
      })
      .populate([
        { path: 'customerId' },
        { path: 'customerUserId', select: 'profilePhotoUrl' },
      ])
      .exec()

    const customerMap = new Map<
      string,
      {
        customerId: string
        customerUserId: string
        customerName: string
        customerPhone: string
        customerAvatar?: string
        transactionCount: number
        archivableCount: number
        totalOwed: number
      }
    >()

    let totalOutstandingAmount = 0

    for (const sale of owingSales) {
      const bal =
        sale.balanceOwed !== undefined && sale.balanceOwed !== null
          ? sale.balanceOwed
          : sale.amount
            ? Math.max(0, sale.amount - (sale.amountPaid || 0))
            : 0

      if (bal <= 0) continue

      const customer = sale.customerId as any
      const customerIdentity = sale.customerUserId as any
      const identityId = customerIdentity?._id
        ? customerIdentity._id.toString()
        : customerIdentity?.toString()
      if (
        !identityId ||
        !customer?._id ||
        !customer.name ||
        !customer.phoneNumber
      ) {
        continue
      }

      totalOutstandingAmount += bal

      const relationshipId = customer._id.toString()
      const custName = customer.name
      const custPhone = customer.phoneNumber
      const custAvatar = customerIdentity?.profilePhotoUrl || ''

      const archivable = !sale.isCollection && sale.paymentRail !== 'paystack'
      const existing = customerMap.get(identityId)
      if (existing) {
        existing.transactionCount += 1
        existing.archivableCount += archivable ? 1 : 0
        existing.totalOwed += bal
      } else {
        customerMap.set(identityId, {
          customerId: relationshipId,
          customerUserId: identityId,
          customerName: custName,
          customerPhone: custPhone,
          customerAvatar: custAvatar,
          transactionCount: 1,
          archivableCount: archivable ? 1 : 0,
          totalOwed: bal,
        })
      }
    }

    return {
      totalOutstandingAmount,
      customers: Array.from(customerMap.values()),
    }
  }

  async recordScan(saleId: string): Promise<Sale> {
    const sale = await this.saleModel.findById(saleId)
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }
    sale.isScanned = true
    const savedSale = await sale.save()

    this.emitSaleEvent('sale.scanned', savedSale)

    return savedSale
  }

  async recordCopy(
    saleId: string,
    serialNumber: string,
    customerFingerprint: string,
    targetBankName?: string,
    targetAccountNumber?: string,
    sourceBankName?: string,
    payerUserId?: string,
  ): Promise<Sale> {
    const sale = await this.requirePendingCustomerSale(
      saleId,
      serialNumber,
      customerFingerprint,
    )
    this.assertPayerIsNotMerchant(sale.merchantId, payerUserId)
    await this.attachPaymentPayer(sale, payerUserId)
    sale.isCopied = true
    if (targetBankName?.trim()) {
      sale.targetBankName = targetBankName.trim()
    }
    if (targetAccountNumber?.trim()) {
      sale.targetAccountNumber = targetAccountNumber.trim()
    }
    if (sourceBankName?.trim()) {
      sale.sourceBankName = sourceBankName.trim()
    }
    const savedSale = await sale.save()

    this.emitSaleEvent('sale.copied', savedSale)

    return savedSale
  }

  async saveCardFromSale(
    saleId: string,
    userId: string,
    customerFingerprint?: string,
  ): Promise<{
    success: boolean
    message: string
    card?: {
      id: string
      brand: string
      last4: string
      bank?: string
      expMonth?: string
      expYear?: string
    }
  }> {
    if (!mongoose.isValidObjectId(saleId) || !mongoose.isValidObjectId(userId)) {
      throw new BadRequestException('Invalid sale or user identifier')
    }

    const sale = await this.saleModel
      .findById(saleId)
      .select('+paystackAuthorizationDetails.authorizationCode')
      .exec()
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }

    if (sale.status !== 'CONFIRMED') {
      throw new BadRequestException('Card can only be saved from a confirmed sale')
    }

    const auth = sale.paystackAuthorizationDetails
    if (!auth || !auth.authorizationCode || auth.reusable !== true) {
      throw new BadRequestException('No reusable card was used for this payment')
    }

    const userObjectId = new Types.ObjectId(userId)
    if (
      sale.customerUserId &&
      String(sale.customerUserId) !== String(userObjectId)
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }

    if (!sale.customerUserId) {
      const normalizedFingerprint = customerFingerprint?.trim()
      if (
        !normalizedFingerprint ||
        !sale.customerFingerprint ||
        sale.customerFingerprint !== normalizedFingerprint
      ) {
        throw new ForbiddenException('This payment belongs to another customer')
      }

      const claimedSale = await this.saleModel
        .findOneAndUpdate(
          {
            _id: sale._id,
            status: 'CONFIRMED',
            customerFingerprint: normalizedFingerprint,
            $or: [
              { customerUserId: { $exists: false } },
              { customerUserId: null },
              { customerUserId: userObjectId },
            ],
          },
          { $set: { customerUserId: userObjectId } },
          { returnDocument: 'after' },
        )
        .exec()
      if (!claimedSale) {
        throw new ForbiddenException('This payment belongs to another customer')
      }
    }

    const user = await this.userModel.findById(userId).exec()
    if (!user) {
      throw new NotFoundException('User not found')
    }

    const existing = (user.savedCards || []).find((c) =>
      auth.signature
        ? c.signature === auth.signature
        : c.last4 === auth.last4 && c.brand === auth.brand && c.bank === auth.bank,
    )

    if (existing) {
      return {
        success: true,
        message: 'Card is already saved to your account',
        card: {
          id: String(existing._id),
          brand: existing.brand || 'card',
          last4: existing.last4 || '••••',
          bank: existing.bank,
          expMonth: existing.expMonth,
          expYear: existing.expYear,
        },
      }
    }

    const newCard = {
      _id: new Types.ObjectId(),
      authorizationCode: auth.authorizationCode,
      email: sale.payerPaystackEmail || 'generalcustomer@firespot.co',
      brand: auth.brand || 'card',
      last4: auth.last4 || '••••',
      expMonth: auth.expMonth,
      expYear: auth.expYear,
      bank: auth.bank,
      cardType: auth.cardType,
      reusable: true,
      signature: auth.signature,
      createdAt: new Date(),
    }

    if (!user.savedCards) {
      user.savedCards = []
    }
    user.savedCards.push(newCard as any)
    await user.save()

    return {
      success: true,
      message: 'Card saved successfully',
      card: {
        id: String(newCard._id),
        brand: newCard.brand,
        last4: newCard.last4,
        bank: newCard.bank,
        expMonth: newCard.expMonth,
        expYear: newCard.expYear,
      },
    }
  }

  async payWithSavedCard(
    saleId: string,
    dto: { cardId: string; customerFingerprint?: string },
    userId: string,
  ): Promise<{ success: true; saleId: string; status: string }> {
    if (!mongoose.isValidObjectId(saleId) || !mongoose.isValidObjectId(userId)) {
      throw new BadRequestException('Invalid sale or user identifier')
    }

    const sale = await this.saleModel.findById(saleId).exec()
    if (!sale) {
      throw new NotFoundException('Sale not found')
    }

    if (
      sale.customerUserId &&
      String(sale.customerUserId) !== String(userId)
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }

    if (sale.status === 'CONFIRMED') {
      return {
        success: true,
        saleId: String(sale._id),
        status: sale.status,
      }
    }

    if (sale.status !== 'PENDING') {
      throw new BadRequestException('Sale is not in a payable state')
    }
    if (this.isSaleExpired(sale)) {
      throw new UnprocessableEntityException('This sale expired at midnight.')
    }

    const normalizedFingerprint = dto.customerFingerprint?.trim()
    if (
      !sale.customerUserId &&
      (!normalizedFingerprint ||
        (sale.customerFingerprint &&
          sale.customerFingerprint !== normalizedFingerprint))
    ) {
      throw new ForbiddenException('This payment belongs to another customer')
    }

    await this.attachPaymentPayer(sale, userId)

    const user = await this.userModel
      .findById(userId)
      .select('+savedCards.authorizationCode')
      .exec()
    if (!user) {
      throw new NotFoundException('Customer account not found')
    }

    const card = (user.savedCards || []).find(
      (c) => String(c._id) === dto.cardId,
    )
    if (!card || !card.authorizationCode || card.reusable !== true) {
      throw new BadRequestException('Saved card not found or cannot be charged')
    }

    const merchant = await this.userModel.findById(sale.merchantId).exec()
    if (!merchant) {
      throw new NotFoundException('Merchant not found')
    }

    this.assertPayerIsNotMerchant(merchant._id, userId)
    await this.assertCanCollect(merchant._id)
    if (
      merchant.savedCardsCheckoutEnabled === false ||
      !merchant.paystackSubaccountCode
    ) {
      throw new ForbiddenException(
        'Saved-card checkout is not available for this business',
      )
    }

    const amount = Number(sale.amount || 0)
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Sale amount must be greater than zero')
    }

    const paystackReference = generateReference('COL-', 12)
    const amountKobo = Math.round(amount * 100)
    const merchantId = String(merchant._id)

    const payerPaystackEmail =
      card.email || this.payerEmailForUser(user)
    const payerName =
      user.fullName || undefined
    const payerPhone = user.fullPhoneNumber

    const claimedSale = await this.saleModel
      .findOneAndUpdate(
        {
          _id: sale._id,
          status: 'PENDING',
          $and: [
            {
              $or: [
                { paystackAttemptStatus: { $exists: false } },
                { paystackAttemptStatus: { $in: ['failed', 'abandoned'] } },
              ],
            },
            {
              $or: [
                { customerUserId: new Types.ObjectId(userId) },
                {
                  $and: [
                    {
                      $or: [
                        { customerUserId: { $exists: false } },
                        { customerUserId: null },
                      ],
                    },
                    {
                      $or: [
                        { customerFingerprint: { $exists: false } },
                        { customerFingerprint: null },
                        { customerFingerprint: normalizedFingerprint },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          $set: {
            paymentRail: 'paystack',
            paystackAttemptStatus: 'initializing',
            paystackReference,
            channel: 'card',
            paymentMethod: 'Card',
            customerUserId: new Types.ObjectId(userId),
            customerFingerprint: normalizedFingerprint,
            payerPaystackEmail,
            customerName: payerName || sale.customerName,
            customerPhone: payerPhone || sale.customerPhone,
          },
        },
        { returnDocument: 'after' },
      )
      .exec()

    if (!claimedSale) {
      throw new ConflictException('This payment is already being processed')
    }

    let capReservationDay: string | undefined
    let attempt: PaystackPaymentAttemptDocument | undefined
    let chargeSucceeded = false

    try {
      capReservationDay = await this.reservePaystackDailyCap(merchant, amount)
      attempt = new this.paystackPaymentAttemptModel({
        saleId: claimedSale._id,
        merchantId: merchant._id,
        reference: paystackReference,
        amountKobo,
        channel: 'card',
        status: 'initializing',
        customerFingerprint: dto.customerFingerprint,
        capReservationDay,
        capReservationAmount: amount,
        capReservationStatus: 'active',
      })

      await attempt.save()
      await this.saleModel.updateOne(
        { _id: claimedSale._id, paystackReference },
        {
          $set: {
            capReservationDay,
            capReservationAmount: amount,
            capReservationStatus: 'active',
          },
        },
      )

      claimedSale.capReservationDay = capReservationDay
      claimedSale.capReservationAmount = amount
      claimedSale.capReservationStatus = 'active'

      this.eventsGateway.server
        .to(merchantId)
        .to(`sale-${String(claimedSale._id)}`)
        .emit('payment.processing', claimedSale)

      const charge = await this.paystackService.chargeAuthorization({
        email: payerPaystackEmail,
        amount: amountKobo,
        authorizationCode: card.authorizationCode,
        reference: paystackReference,
        subaccount: merchant.paystackSubaccountCode,
        transactionCharge: firespotChargeKobo(amount),
        bearer: 'subaccount',
        metadata: {
          merchantId,
          saleId: String(claimedSale._id),
          serialNumber: claimedSale.serialNumber,
          fsReference: claimedSale.reference,
          payerUserId: String(user._id),
          payerPhone,
          cardLast4: card.last4,
          cardBrand: card.brand,
        },
      })

      if (!charge.success) {
        await this.releaseFailedPaystackAttempt(attempt, 'failed')
        await this.saleModel.updateOne(
          { _id: claimedSale._id, paystackReference },
          {
            $unset: { paymentRail: '', paystackReference: '' },
            $set: {
              paystackAttemptStatus: 'failed',
              capReservationStatus: 'released',
            },
          },
        )
        throw new BadRequestException(charge.message || 'Card was declined')
      }

      chargeSucceeded = true
      attempt.status = 'success'
      await attempt.save()

      const verified = await this.paystackService
        .verifyTransaction(paystackReference)
        .catch(() => null)

      const confirmedSale = await this.confirmPaystackSale(paystackReference, {
        status: 'success',
        reference: paystackReference,
        amount: amountKobo,
        channel: 'card',
        currency: verified?.currency || 'NGN',
        fees: verified?.fees,
        domain: verified?.domain || 'live',
        paid_at: verified?.paidAt || new Date().toISOString(),
        authorization: {
          authorization_code: card.authorizationCode,
          brand: card.brand,
          last4: card.last4,
          bank: card.bank,
          card_type: card.cardType,
          reusable: true,
          exp_month: card.expMonth,
          exp_year: card.expYear,
          signature: card.signature,
        },
      })

      if (confirmedSale?.status === 'CONFIRMED') {
        try {
          await this.userModel.updateOne(
            { _id: user._id },
            { $set: { 'savedCards.$[card].lastUsedAt': new Date() } },
            { arrayFilters: [{ 'card._id': card._id }] },
          )
        } catch (error) {
          this.logger.warn(
            `Could not update saved-card recency for user ${user._id}: ${error}`,
          )
        }
      }

      const resultSale = confirmedSale || claimedSale
      return {
        success: true,
        saleId: String(resultSale._id),
        status: resultSale.status,
      }
    } catch (error) {
      if (!chargeSucceeded) {
        if (attempt && capReservationDay && !attempt.isNew) {
          await this.releaseFailedPaystackAttempt(attempt, 'failed').catch(
            () => undefined,
          )
        } else if (capReservationDay) {
          await this.releasePaystackDailyCap(
            merchant._id as Types.ObjectId,
            capReservationDay,
            amount,
          ).catch(() => undefined)
        }
        await this.saleModel
          .updateOne(
            { _id: claimedSale._id, paystackReference },
            {
              $unset: { paymentRail: '', paystackReference: '' },
              $set: {
                paystackAttemptStatus: 'failed',
                capReservationStatus: 'released',
              },
            },
          )
          .catch(() => undefined)
      }
      throw error
    }
  }

  async getOngoingSales(merchantId: string): Promise<SaleDocument[]> {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const { startOfDay } = this.collectionDay(new Date())

    // Unpaid manual collections expire at midnight. Paystack payments and
    // payments with customer evidence keep their existing recovery lifecycle.
    await this.saleModel.updateMany(
      {
        merchantId: merchantObjectId,
        status: 'PENDING',
        isCollection: true,
        isArchived: { $ne: true },
        createdAt: { $lt: startOfDay },
        paymentRail: { $ne: 'paystack' },
        receiptUrl: { $in: [null, ''] },
        customerMarkedPaidAt: null,
      },
      {
        $set: {
          isArchived: true,
          archiveReason: 'Expired at midnight',
        },
      },
    )

    return this.saleModel
      .find({
        merchantId: merchantObjectId,
        status: 'PENDING',
        isCollection: true,
        isArchived: { $ne: true },
        createdAt: { $gte: startOfDay },
      })
      .sort({ createdAt: -1 })
      .populate(saleCustomerPopulate())
      .exec()
  }

  async clearAllOngoingSales(
    merchantId: string,
  ): Promise<{ count: number }> {
    const merchantObjectId = new Types.ObjectId(merchantId)
    const { startOfDay } = this.collectionDay(new Date())

    const result = await this.saleModel.updateMany(
      {
        merchantId: merchantObjectId,
        status: 'PENDING',
        isCollection: true,
        isArchived: { $ne: true },
        createdAt: { $gte: startOfDay },
        paymentRail: { $ne: 'paystack' },
      },
      {
        $set: {
          status: 'CANCELLED',
          cancelledBy: 'merchant',
        },
      },
    )

    return { count: result.modifiedCount || 0 }
  }
}
