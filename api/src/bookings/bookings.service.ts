import { Refund, RefundDocument } from "../schemas/refund.schema";
import { BookingChangesService } from "./booking-changes.service";
import { depositRefundStatus } from "./booking-refund-status";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { generateReference } from "../common/reference";
import { verifiedPayment } from "../orders/order-payment.service";
import { firespotChargeKobo } from "../payments/fees";
import { SalesService } from "../sales/sales.service";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { PaystackService } from "../users/services/paystack.service";
import {
  BOOKING_REFERENCE_PREFIX,
  BookingPaymentService,
} from "./booking-payment.service";
import { BookingDecisionsService } from "./booking-decisions.service";
import {
  bookingDeposit,
  bookingLength,
  freeCancelHours,
} from "./booking-rules";
import { generateHandoverToken, generateOrderPin } from "../orders/order-codes";
import { BookingBalanceService } from "./booking-balance.service";
import { BookingPlacesService } from "./booking-places.service";
import {
  BookingShopService,
  shopChannels,
  type BookingShop,
} from "./booking-shop.service";
import {
  bookingState,
  bookingView,
  HOLD_MS,
  type BookingShopSummary,
} from "./booking-view";
import type {
  ChangeBookingTimeDto,
  CreateBookingDto,
  PayBookingDto,
} from "./dto/booking.dto";
import type { AnswerBookingTimeDto } from "./dto/shop-booking.dto";

const MINUTE_MS = 60_000;
const RECHECK_MS = 5_000;
const PAYMENT_FAILED_REASON =
  "Your card couldn't be charged, so nothing was taken.";
const TAKEN = "That time was just taken";

export type PayBookingResult =
  { status: "redirect"; authorizationUrl: string } | { status: "paid" };

/** A customer's bookings: holding a time, paying the deposit, seeing them. */
@Injectable()
export class BookingsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly shops: BookingShopService,
    private readonly payments: BookingPaymentService,
    private readonly sales: SalesService,
    private readonly paystack: PaystackService,
    private readonly decisions: BookingDecisionsService,
    private readonly places: BookingPlacesService,
    private readonly balance: BookingBalanceService,
    private readonly changes: BookingChangesService,
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
  ) {}

  /** Holds the time while the customer pays, or sends it if there's no deposit. */
  async create(customerId: string, dto: CreateBookingDto) {
    if (customerId === dto.merchantId) {
      throw new ForbiddenException("You can't book your own shop");
    }
    const customer = await this.userModel
      .findById(customerId)
      .select("fullName fullPhoneNumber")
      .exec();
    if (!customer?.fullPhoneNumber) {
      throw new ForbiddenException("Add your phone number to book");
    }
    const shop = await this.shops.load(dto.merchantId);
    const services = await this.shops.pick(dto.merchantId, dto.serviceIds);
    const person = this.shops.person(shop, dto.staff);
    const startsAt = new Date(dto.startsAt);
    const deposit = bookingDeposit(services, shop.setup.deposit);
    if (deposit > 0 && !shop.canPayOnline) {
      throw new UnprocessableEntityException(
        "This shop can't take deposits right now",
      );
    }
    await this.shops.assertOpen(shop, services, startsAt, person);

    const { lengthMinutes, blockMinutes } = bookingLength(services);
    const held = await this.bookingModel.create({
      merchantId: shop.merchant._id,
      customerUserId: customer._id,
      customerName: customer.fullName,
      customerPhone: customer.fullPhoneNumber,
      services: services.map((service) => ({
        productId: service._id,
        name: service.name,
        imageUrl: service.imageUrl,
        price: service.price,
        durationMinutes: service.durationMinutes,
        gapMinutes: service.gapMinutes ?? 0,
      })),
      staffKey: person?.key,
      staffName: person?.name,
      startsAt,
      endsAt: new Date(startsAt.getTime() + lengthMinutes * MINUTE_MS),
      blockEndsAt: new Date(startsAt.getTime() + blockMinutes * MINUTE_MS),
      total: services.reduce((sum, service) => sum + service.price, 0),
      deposit,
      status: "held",
      holdExpiresAt: new Date(Date.now() + HOLD_MS),
      pin: generateOrderPin(),
      checkInToken: generateHandoverToken(),
    });
    await this.keepIfFirst(shop, held);

    const booking =
      deposit === 0 ? await this.payments.send(held, new Date()) : held;
    return bookingView(booking, await this.summary(shop));
  }

  async get(customerId: string, bookingId: string) {
    const found = await this.withCheckIn(
      await this.own(customerId, bookingId, "+pin +checkInToken"),
    );
    const refreshed = (await this.refresh(found)) ?? found;
    const booking = await this.balance.settlePending(refreshed);
    return this.view(booking);
  }

  /** Cancels a confirmed booking; inside the window the shop keeps the deposit. */
  async cancel(customerId: string, bookingId: string) {
    const booking = await this.own(customerId, bookingId);
    return this.view(await this.changes.customerCancel(booking));
  }

  /** Moves a confirmed booking, or asks the shop when it's too close. */
  async changeTime(
    customerId: string,
    bookingId: string,
    dto: ChangeBookingTimeDto,
  ) {
    const booking = await this.own(customerId, bookingId);
    return this.view(
      await this.changes.customerChangeTime(booking, new Date(dto.startsAt)),
    );
  }

  private async view(booking: BookingDocument) {
    const [shop, refundStatus] = await Promise.all([
      this.shops.load(String(booking.merchantId)).catch((): null => null),
      depositRefundStatus(this.refundModel, booking),
    ]);
    return bookingView(
      booking,
      shop ? await this.summary(shop) : bare(booking),
      refundStatus,
    );
  }

  /** Pays the balance the shop asked for on the day, through Paystack. */
  async payBalance(customerId: string, bookingId: string, dto: PayBookingDto) {
    const booking = await this.own(customerId, bookingId);
    const shop = await this.shops.load(String(booking.merchantId));
    const channel = this.channel(shop, dto.channel);
    return this.balance.pay(booking, shop, customerId, channel);
  }

  /** The customer's sent bookings, newest first. */
  async list(customerId: string) {
    const bookings = await this.bookingModel
      .find({
        customerUserId: new Types.ObjectId(customerId),
        sequence: { $exists: true },
      })
      .sort({ startsAt: -1 })
      .limit(50)
      .exec();
    const merchantIds = [
      ...new Set(bookings.map((booking) => String(booking.merchantId))),
    ];
    const merchants = await this.userModel
      .find({ _id: { $in: merchantIds.map((id) => new Types.ObjectId(id)) } })
      .select("businessName merchantSlug businessImageUrl mainAddress")
      .lean<
        Array<{
          _id: Types.ObjectId;
          businessName?: string;
          merchantSlug?: string;
          businessImageUrl?: string;
          mainAddress?: { address?: string; city?: string; state?: string };
        }>
      >()
      .exec();
    const byId = new Map(merchants.map((m) => [String(m._id), m]));
    const places = await this.places.forShops(
      merchants.map((m) => ({ id: String(m._id), mainAddress: m.mainAddress })),
    );
    return {
      bookings: bookings.map((booking) => {
        const merchant = byId.get(String(booking.merchantId));
        return bookingView(booking, {
          id: String(booking.merchantId),
          name: merchant?.businessName,
          slug: merchant?.merchantSlug,
          imageUrl: merchant?.businessImageUrl,
          ...places.get(String(booking.merchantId)),
        });
      }),
    };
  }

  /** The customer takes the suggested time, another free time, or neither. */
  async answer(
    customerId: string,
    bookingId: string,
    dto: AnswerBookingTimeDto,
  ) {
    const booking = await this.own(customerId, bookingId);
    const answered = await this.decisions.answer(
      booking,
      dto.accept,
      new Date(),
      dto.startsAt ? new Date(dto.startsAt) : undefined,
    );
    const shop = await this.shops
      .load(String(answered.merchantId))
      .catch((): null => null);
    return bookingView(
      answered,
      shop ? await this.summary(shop) : bare(answered),
    );
  }

  /** Free times on a day for a booking the shop moved, its own time left out. */
  async slots(customerId: string, bookingId: string, date: string) {
    const booking = await this.own(customerId, bookingId);
    return this.shops.bookingSlots(booking, date);
  }

  async pay(
    customerId: string,
    bookingId: string,
    dto: PayBookingDto,
  ): Promise<PayBookingResult> {
    const found = await this.own(customerId, bookingId);
    if (found.depositPaidAt || found.deposit === 0) return { status: "paid" };
    const settled = await this.settlePreviousAttempt(found);
    if (settled) return settled;

    const shop = await this.shops.load(String(found.merchantId));
    if (!shop.canPayOnline || !shop.merchant.paystackSubaccountCode) {
      throw new UnprocessableEntityException(
        "This shop can't take deposits right now",
      );
    }
    const lapsed = bookingState(found) === "expired";
    const booking = lapsed ? await this.rehold(shop, found) : found;
    if (!lapsed && !dto.channel && booking.authorizationUrl) {
      return { status: "redirect", authorizationUrl: booking.authorizationUrl };
    }
    const channel = this.channel(shop, dto.channel);

    await this.payments.releaseHold(booking);
    const reference = generateReference(BOOKING_REFERENCE_PREFIX, 12);
    const dayKey = await this.sales.reserveOrderCollection(
      String(shop.merchant._id),
      booking.deposit,
    );
    const previous = booking.paystackReference;
    const claimed = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: "held", depositPaidAt: null },
        {
          $set: {
            paystackReference: reference,
            capReservationDay: dayKey,
            capReservationAmount: booking.deposit,
            capReservationStatus: "active",
          },
          $unset: { authorizationUrl: 1, failureReason: 1 },
          ...(previous ? { $addToSet: { previousReferences: previous } } : {}),
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) {
      await this.sales.releaseOrderCollection(
        shop.merchant._id,
        dayKey,
        booking.deposit,
      );
      throw new ConflictException("This deposit is already being paid");
    }
    try {
      return await this.startPaystack(claimed, shop, customerId, channel);
    } catch (error) {
      await this.payments.failPayment(
        reference,
        (error as Error).message || "Payment could not start",
      );
      throw error;
    }
  }

  // ---- helpers --------------------------------------------------------

  /**
   * Two customers can hold the same time at once. Only the earlier hold
   * counts; the later one is given up before anyone pays.
   */
  private async keepIfFirst(shop: BookingShop, held: BookingDocument) {
    const services = held.services.map((service) => ({
      _id: service.productId,
      name: service.name,
      price: service.price,
      durationMinutes: service.durationMinutes,
      gapMinutes: service.gapMinutes,
    }));
    try {
      await this.shops.assertOpen(
        shop,
        services,
        held.startsAt,
        held.staffKey
          ? { key: held.staffKey, name: held.staffName ?? "" }
          : null,
        { exceptBookingId: held._id, asOf: held.createdAt },
      );
    } catch (error) {
      await this.bookingModel.deleteOne({ _id: held._id }).exec();
      throw error;
    }
  }

  /** A lapsed hold can be paid if the time is still free. */
  private async rehold(
    shop: BookingShop,
    booking: BookingDocument,
  ): Promise<BookingDocument> {
    const services = await this.shops
      .pick(
        String(booking.merchantId),
        booking.services.map((service) => String(service.productId)),
      )
      .catch((): null => null);
    const person = booking.staffKey
      ? { key: booking.staffKey, name: booking.staffName ?? "" }
      : null;
    const open =
      services &&
      (await this.shops
        .assertOpen(shop, services, booking.startsAt, person, {
          exceptBookingId: booking._id,
        })
        .then(() => true)
        .catch(() => false));
    if (!open) throw new ConflictException(TAKEN);
    const reheld = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, depositPaidAt: null },
        {
          $set: {
            status: "held",
            holdExpiresAt: new Date(Date.now() + HOLD_MS),
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!reheld) throw new ConflictException("This deposit is already paid");
    return reheld;
  }

  private channel(shop: BookingShop, requested?: string) {
    const enabled = shopChannels(shop);
    if (requested && !enabled.includes(requested as never)) {
      throw new UnprocessableEntityException(
        "That payment channel is not currently available.",
      );
    }
    return requested;
  }

  private async startPaystack(
    booking: BookingDocument,
    shop: BookingShop,
    customerId: string,
    channel?: string,
  ): Promise<PayBookingResult> {
    const customer = await this.userModel
      .findById(customerId)
      .select("fullPhoneNumber")
      .exec();
    const session = await this.paystack.initializeTransaction({
      email: this.sales.paystackEmailFor(customer),
      amount: Math.round(booking.deposit * 100),
      reference: booking.paystackReference ?? "",
      callbackUrl: callbackUrl(booking),
      subaccount: shop.merchant.paystackSubaccountCode,
      transactionCharge: firespotChargeKobo(booking.deposit),
      bearer: "subaccount",
      channels: channel ? [channel] : undefined,
      metadata: {
        type: "booking",
        bookingId: String(booking._id),
        merchantId: String(shop.merchant._id),
        payerUserId: customerId,
      },
    });
    await this.bookingModel.updateOne(
      { _id: booking._id, paystackReference: booking.paystackReference },
      { $set: { authorizationUrl: session.authorizationUrl } },
    );
    return { status: "redirect", authorizationUrl: session.authorizationUrl };
  }

  /** Before a new attempt, a paid earlier one sends the booking instead. */
  private async settlePreviousAttempt(
    booking: BookingDocument,
  ): Promise<PayBookingResult | null> {
    const reference = booking.paystackReference;
    if (!reference) return null;
    const verified = await verifiedPayment(this.paystack, reference);
    if (verified?.status !== "success") return null;
    await this.payments.confirmPayment(reference, verified);
    return { status: "paid" };
  }

  /**
   * While the customer waits on the result page, ask Paystack how the deposit
   * went, at most every few seconds, so it shows without the webhook.
   */
  private async refresh(
    booking: BookingDocument,
  ): Promise<BookingDocument | null> {
    const reference = booking.paystackReference;
    if (booking.depositPaidAt || !reference || booking.failureReason) {
      return null;
    }
    const claimed = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          depositPaidAt: null,
          $or: [
            { lastCheckedAt: { $exists: false } },
            { lastCheckedAt: { $lte: new Date(Date.now() - RECHECK_MS) } },
          ],
        },
        { $set: { lastCheckedAt: new Date() } },
      )
      .exec();
    if (!claimed) return null;
    const verified = await verifiedPayment(this.paystack, reference);
    if (verified?.status === "success") {
      await this.payments.confirmPayment(reference, verified);
    } else if (verified?.status === "failed") {
      await this.payments.failPayment(reference, PAYMENT_FAILED_REASON);
    } else {
      return null;
    }
    return this.bookingModel.findById(booking._id).exec();
  }

  /** A booking made before check-in codes existed gets them now. */
  private async withCheckIn(
    booking: BookingDocument,
  ): Promise<BookingDocument> {
    if (booking.pin && booking.checkInToken) return booking;
    const pin = generateOrderPin();
    const checkInToken = generateHandoverToken();
    await this.bookingModel
      .updateOne(
        { _id: booking._id, checkInToken: { $exists: false } },
        { $set: { pin, checkInToken } },
      )
      .exec();
    const saved = await this.bookingModel
      .findById(booking._id)
      .select("+pin +checkInToken")
      .exec();
    return saved ?? booking;
  }

  private async own(customerId: string, bookingId: string, secrets = "") {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException("Booking not found");
    }
    const query = this.bookingModel.findOne({
      _id: new Types.ObjectId(bookingId),
      customerUserId: new Types.ObjectId(customerId),
    });
    const booking = await (secrets ? query.select(secrets) : query).exec();
    if (!booking) throw new NotFoundException("Booking not found");
    return booking;
  }

  private async summary(shop: BookingShop): Promise<BookingShopSummary> {
    const id = String(shop.merchant._id);
    return {
      id,
      name: shop.merchant.businessName,
      slug: shop.merchant.merchantSlug,
      imageUrl: shop.merchant.businessImageUrl,
      paystackChannels: shopChannels(shop),
      freeCancelHours: freeCancelHours(shop.setup),
      ...(await this.places.forShop(id, shop.merchant.mainAddress)),
    };
  }
}

function bare(booking: BookingDocument): BookingShopSummary {
  return { id: String(booking.merchantId) };
}

function callbackUrl(booking: BookingDocument): string {
  const frontend = (
    process.env.FRONTEND_URL || "https://lite.firespot.co"
  ).replace(/\/$/, "");
  return `${frontend}/book/status?id=${String(booking._id)}`;
}
