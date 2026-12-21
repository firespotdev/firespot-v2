import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { generateReference } from "../common/reference";
import {
  verifiedPayment,
  type PaystackPaymentData,
} from "../orders/order-payment.service";
import { firespotChargeKobo, splitBreakdown } from "../payments/fees";
import { validatePaystackPaidValue } from "../payments/payment-validation";
import { SalesService } from "../sales/sales.service";
import {
  Booking,
  type BalancePayment,
  type BookingDocument,
} from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { PaystackService } from "../users/services/paystack.service";
import { BookingNotifier, type BookingMessage } from "./booking-notifier";
import type { BookingShop } from "./booking-shop.service";
import { balanceDue, formatBookingNumber } from "./booking-view";

/** Paystack references for the balance paid on the day. */
export const BALANCE_REFERENCE_PREFIX = "BKB-";
/** How often a waiting customer's page may ask Paystack. */
const RECHECK_MS = 5_000;
/** References for cash the shop took for the balance. */
export const CASH_REFERENCE_PREFIX = "BKC-";

export interface PayBalanceResult {
  status: "redirect";
  authorizationUrl: string;
}

const site = () =>
  (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(/\/+$/, "");

/**
 * The balance on the day: the shop asks for it (all or part), the customer
 * pays through Paystack or in cash, and the visit is done once nothing is
 * left. Webhooks repeat, so every step is safe to run twice.
 */
@Injectable()
export class BookingBalanceService {
  private readonly logger = new Logger(BookingBalanceService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly sales: SalesService,
    private readonly paystack: PaystackService,
    private readonly notifier: BookingNotifier,
  ) {}

  /** The shop asks the customer for an amount, at most what's left. */
  async request(
    id: Types.ObjectId,
    amount: number,
    now = new Date(),
  ): Promise<BookingDocument> {
    const booking = await this.started(id);
    const due = balanceDue(booking);
    if (amount <= 0 || amount > due) {
      throw new BadRequestException(
        `Collect between ₦1 and ₦${due.toLocaleString("en-NG")}`,
      );
    }
    const asked = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: "in_progress" },
        { $set: { balanceRequest: { amount, requestedAt: now } } },
        { returnDocument: "after" },
      )
      .exec();
    if (!asked) throw new ConflictException("This booking just changed");
    return asked;
  }

  /** The customer opens a Paystack checkout for the amount asked. */
  async pay(
    booking: BookingDocument,
    shop: BookingShop,
    customerId: string,
    channel?: string,
  ): Promise<PayBalanceResult> {
    const request = booking.balanceRequest;
    if (booking.status !== "in_progress" || !request) {
      throw new ConflictException("There's nothing to pay right now");
    }
    if (!channel && request.reference && request.authorizationUrl) {
      return { status: "redirect", authorizationUrl: request.authorizationUrl };
    }
    if (!shop.canPayOnline || !shop.merchant.paystackSubaccountCode) {
      throw new UnprocessableEntityException(
        "This shop can't take payments online right now",
      );
    }
    const reference = generateReference(BALANCE_REFERENCE_PREFIX, 12);
    const dayKey = await this.sales.reserveOrderCollection(
      String(shop.merchant._id),
      request.amount,
    );
    const claimed = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          status: "in_progress",
          "balanceRequest.requestedAt": request.requestedAt,
        },
        {
          $set: { "balanceRequest.reference": reference },
          $unset: { "balanceRequest.authorizationUrl": 1 },
          $push: {
            balanceAttempts: {
              reference,
              amount: request.amount,
              capReservationDay: dayKey,
              capStatus: "active",
            },
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) {
      await this.sales.releaseOrderCollection(
        shop.merchant._id,
        dayKey,
        request.amount,
      );
      throw new ConflictException("The shop changed the amount. Refresh.");
    }
    if (request.reference)
      await this.releaseAttempt(claimed, request.reference);
    try {
      return await this.startPaystack(claimed, shop, customerId, {
        reference,
        amount: request.amount,
        channel,
      });
    } catch (error) {
      await this.releaseAttempt(claimed, reference);
      throw error;
    }
  }

  /** A Paystack balance payment went through. */
  async confirmPaystack(
    reference: string,
    data: PaystackPaymentData,
  ): Promise<BookingDocument | null> {
    const booking = await this.bookingModel
      .findOne({ "balanceAttempts.reference": reference })
      .exec();
    const attempt = booking?.balanceAttempts.find(
      (candidate) => candidate.reference === reference,
    );
    if (!booking || !attempt) {
      this.logger.error(`No booking for balance payment ${reference}`);
      return null;
    }
    if (booking.balancePayments.some((paid) => paid.reference === reference)) {
      return booking;
    }
    const validation = validatePaystackPaidValue(data, {
      reference,
      amountKobo: Math.round(attempt.amount * 100),
    });
    if (validation.valid === false) {
      this.logger.error(
        `Balance payment ${reference} did not match: ${validation.reason}`,
      );
      return null;
    }
    const fee = typeof data.fees === "number" ? data.fees / 100 : undefined;
    const payment: BalancePayment = {
      amount: attempt.amount,
      method: "paystack",
      reference,
      paidAt: paidAtOf(data),
      net: splitBreakdown(attempt.amount, fee).net,
      paystackFee: fee,
      channel: data.channel,
      paystackTransactionId: typeof data.id === "number" ? data.id : undefined,
    };
    return this.settle(booking, payment);
  }

  /**
   * While the customer waits after paying, ask Paystack about the open
   * checkout, at most every few seconds, so it shows without the webhook.
   */
  async settlePending(
    booking: BookingDocument,
    now = new Date(),
  ): Promise<BookingDocument> {
    const reference = booking.balanceRequest?.reference;
    if (!reference) return booking;
    const claimed = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          "balanceRequest.reference": reference,
          $or: [
            { "balanceRequest.checkedAt": { $exists: false } },
            {
              "balanceRequest.checkedAt": {
                $lte: new Date(now.getTime() - RECHECK_MS),
              },
            },
          ],
        },
        { $set: { "balanceRequest.checkedAt": now } },
      )
      .exec();
    if (!claimed) return booking;
    const verified = await verifiedPayment(this.paystack, reference);
    if (verified?.status !== "success") return booking;
    return (await this.confirmPaystack(reference, verified)) ?? booking;
  }

  /** The shop took the amount it asked for in cash. */
  async recordCash(
    id: Types.ObjectId,
    now = new Date(),
  ): Promise<BookingDocument> {
    const booking = await this.started(id);
    const request = booking.balanceRequest;
    if (!request) {
      throw new ConflictException("Choose how much to collect first");
    }
    const amount = Math.min(request.amount, balanceDue(booking));
    if (amount <= 0) throw new ConflictException("Nothing is left to pay");
    const settled = await this.settle(booking, {
      amount,
      method: "cash",
      reference: generateReference(CASH_REFERENCE_PREFIX, 12),
      paidAt: now,
      net: amount,
    });
    if (!settled) throw new ConflictException("This booking just changed");
    if (request.reference)
      await this.releaseAttempt(settled, request.reference);
    return settled;
  }

  /** Payments whose sale didn't get written, for the timer. */
  async retryMissingSales(): Promise<void> {
    const missing = await this.bookingModel
      .find({
        balancePayments: { $elemMatch: { saleId: { $exists: false } } },
      })
      .limit(50)
      .exec();
    for (const booking of missing) {
      for (const payment of booking.balancePayments.filter((p) => !p.saleId)) {
        await this.writeSale(booking, payment);
      }
    }
  }

  // ---- helpers --------------------------------------------------------

  private async started(id: Types.ObjectId): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(id).exec();
    if (!booking) throw new NotFoundException("Booking not found");
    if (booking.status !== "in_progress") {
      throw new ConflictException("Check the customer in first");
    }
    return booking;
  }

  /** Saves the payment once, writes its sale, and finishes a paid visit. */
  private async settle(
    booking: BookingDocument,
    payment: BalancePayment,
  ): Promise<BookingDocument | null> {
    const clearsRequest =
      payment.method === "cash" ||
      booking.balanceRequest?.reference === payment.reference;
    const saved = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          "balancePayments.reference": { $ne: payment.reference },
        },
        {
          $push: { balancePayments: payment },
          ...(clearsRequest ? { $unset: { balanceRequest: 1 } } : {}),
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!saved) return this.bookingModel.findById(booking._id).exec();
    await this.writeSale(saved, payment);
    if (payment.method === "paystack") {
      await this.releaseAttempt(saved, payment.reference ?? "");
    }
    const settled = await this.finishIfPaid(saved);
    // Only the payment that finishes the visit thanks the customer.
    if (saved.status === "in_progress" && settled.status === "done") {
      await this.notifier.bookingChanged(settled, {
        customer: await this.thanks(settled),
      });
    } else {
      await this.notifier.bookingChanged(settled);
    }
    return settled;
  }

  private async thanks(booking: BookingDocument): Promise<BookingMessage> {
    const shop = await this.userModel
      .findById(booking.merchantId)
      .select("businessName")
      .lean<{ businessName?: string }>()
      .exec();
    return [
      `Booking ${formatBookingNumber(booking.sequence) ?? ""} is done`,
      `Thanks for visiting ${shop?.businessName ?? "the shop"}. Your receipt is in Activity.`,
    ];
  }

  private async finishIfPaid(
    booking: BookingDocument,
  ): Promise<BookingDocument> {
    if (booking.status !== "in_progress" || balanceDue(booking) > 0) {
      return booking;
    }
    const done = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: "in_progress" },
        { $set: { status: "done", doneAt: new Date() } },
        { returnDocument: "after" },
      )
      .exec();
    return done ?? booking;
  }

  /** The payment becomes the shop's sale. A failure is retried by the timer. */
  private async writeSale(booking: BookingDocument, payment: BalancePayment) {
    try {
      const number = formatBookingNumber(booking.sequence) ?? "";
      const sale = await this.sales.recordBookingBalanceSale({
        id: booking._id,
        merchantId: booking.merchantId,
        reference: payment.reference ?? "",
        method: payment.method,
        total: payment.amount,
        description: `Booking ${number} balance`.replace(/\s+/g, " "),
        completedAt: payment.paidAt,
        customerUserId: booking.customerUserId,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        channel: payment.channel,
        paystackFee: payment.paystackFee,
        paystackReference:
          payment.method === "paystack" ? payment.reference : undefined,
        paystackTransactionId: payment.paystackTransactionId,
        items: [
          {
            productId: "",
            productName: `Balance for ${booking.services.map((service) => service.name).join(", ")}`,
            price: payment.amount,
            quantity: 1,
          },
        ],
      });
      await this.bookingModel
        .updateOne(
          { _id: booking._id, "balancePayments.reference": payment.reference },
          { $set: { "balancePayments.$.saleId": sale._id } },
        )
        .exec();
    } catch (error) {
      this.logger.error(
        `Balance sale for booking ${String(booking._id)} failed: ${(error as Error).message}`,
      );
    }
  }

  /** Gives back the daily-limit hold of one checkout. Safe to repeat. */
  private async releaseAttempt(booking: BookingDocument, reference: string) {
    const released = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          balanceAttempts: { $elemMatch: { reference, capStatus: "active" } },
        },
        { $set: { "balanceAttempts.$.capStatus": "released" } },
      )
      .exec();
    const attempt = released?.balanceAttempts.find(
      (candidate) => candidate.reference === reference,
    );
    if (!attempt) return;
    await this.sales
      .releaseOrderCollection(
        booking.merchantId,
        attempt.capReservationDay,
        attempt.amount,
      )
      .catch((error) =>
        this.logger.error(`Could not release balance hold: ${error}`),
      );
  }

  private async startPaystack(
    booking: BookingDocument,
    shop: BookingShop,
    customerId: string,
    checkout: { reference: string; amount: number; channel?: string },
  ): Promise<PayBalanceResult> {
    const { reference, amount, channel } = checkout;
    const customer = await this.userModel
      .findById(customerId)
      .select("fullPhoneNumber")
      .exec();
    const session = await this.paystack.initializeTransaction({
      email: this.sales.paystackEmailFor(customer),
      amount: Math.round(amount * 100),
      reference,
      callbackUrl: `${site()}/activity/bookings/${String(booking._id)}`,
      subaccount: shop.merchant.paystackSubaccountCode,
      transactionCharge: firespotChargeKobo(amount),
      bearer: "subaccount",
      channels: channel ? [channel] : undefined,
      metadata: {
        type: "booking_balance",
        bookingId: String(booking._id),
        merchantId: String(shop.merchant._id),
        payerUserId: customerId,
      },
    });
    await this.bookingModel
      .updateOne(
        { _id: booking._id, "balanceRequest.reference": reference },
        {
          $set: { "balanceRequest.authorizationUrl": session.authorizationUrl },
        },
      )
      .exec();
    return { status: "redirect", authorizationUrl: session.authorizationUrl };
  }
}

function paidAtOf(data: PaystackPaymentData): Date {
  const at = data.paid_at ? new Date(data.paid_at) : new Date();
  return Number.isNaN(at.getTime()) ? new Date() : at;
}
