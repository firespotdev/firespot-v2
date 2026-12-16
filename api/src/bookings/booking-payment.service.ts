import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { validatePaystackPaidValue } from "../payments/payment-validation";
import {
  BookingCounter,
  BookingCounterDocument,
} from "../schemas/booking-counter.schema";
import {
  Booking,
  BookingDocument,
  type BookingState,
} from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import type { PaystackPaymentData } from "../orders/order-payment.service";
import { BookingMoneyService } from "./booking-money.service";
import { BookingNotifier } from "./booking-notifier";
import {
  bookingWhen,
  formatBookingNumber,
  HOLD_MS,
  respondByFor,
  serviceSummary,
  shopTimeZone,
} from "./booking-view";

/** States a deposit can be paid in: a hold, even a lapsed one, or a quote. */
const PAYABLE: BookingState[] = ["held", "expired", "quoted"];

/** The Paystack reference prefix for booking deposits. */
export const BOOKING_REFERENCE_PREFIX = "BKG-";

/**
 * Turns a paid deposit into a booking request. Paystack redelivers webhooks
 * and the result page asks too, so every step is safe to run twice.
 */
/** "2 services . Thu 10:00 AM", as Bookings / New request alert words it. */
function alertLine(
  booking: Pick<BookingDocument, "services" | "startsAt">,
  timeZone: string,
): string {
  const count = booking.services.length;
  const at = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(booking.startsAt);
  return `${count} service${count === 1 ? "" : "s"} . ${at}`;
}

@Injectable()
export class BookingPaymentService {
  private readonly logger = new Logger(BookingPaymentService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(BookingCounter.name)
    private readonly counterModel: Model<BookingCounterDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly money: BookingMoneyService,
    private readonly notifier: BookingNotifier,
  ) {}

  async confirmPayment(
    reference: string,
    data: PaystackPaymentData,
  ): Promise<BookingDocument | null> {
    const booking = await this.bookingModel
      .findOne({
        $or: [
          { paystackReference: reference },
          { previousReferences: reference },
        ],
      })
      .exec();
    if (!booking) {
      this.logger.error(`No booking for payment ${reference}`);
      return null;
    }
    if (booking.depositPaidAt) return booking;
    const validation = validatePaystackPaidValue(data, {
      reference,
      amountKobo: Math.round(booking.deposit * 100),
    });
    if (validation.valid === false) {
      this.logger.error(
        `Booking payment ${reference} did not match: ${validation.reason}`,
      );
      return null;
    }
    const paidAt = paidAtOf(data);
    // Money was taken, so even a hold that ran out becomes a request; the
    // shop can still decline it.
    const claimed = await this.bookingModel
      .findOneAndUpdate(
        {
          _id: booking._id,
          depositPaidAt: null,
          status: { $in: PAYABLE },
        },
        {
          $set: {
            depositPaidAt: paidAt,
            paystackReference: reference,
            paystackTransactionId:
              typeof data.id === "number" ? data.id : undefined,
            paystackFee:
              typeof data.fees === "number" ? data.fees / 100 : undefined,
            paymentChannel: data.channel,
          },
          $unset: { authorizationUrl: 1, failureReason: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) return this.bookingModel.findById(booking._id).exec();
    // The deposit keeps its share of the daily limit until it becomes a
    // sale or goes back to the customer.
    return this.send(claimed, paidAt);
  }

  /**
   * Sends a held booking to the shop: it gets its number, and is confirmed
   * at once when the shop confirms bookings itself.
   */
  async send(booking: BookingDocument, at: Date): Promise<BookingDocument> {
    const merchant = await this.userModel
      .findById(booking.merchantId)
      .select("activeHoursSetup businessName")
      .lean<Pick<UserDocument, "activeHoursSetup">>()
      .exec();
    // A booking the shop made, or priced itself, needs no answer from it.
    const instant =
      Boolean(booking.bookedByShop) ||
      Boolean(booking.quote) ||
      Boolean(
        merchant?.activeHoursSetup?.appointmentAndReservation
          ?.instantConfirmation,
      );
    // A quote has had its number since it was asked for.
    const sequence =
      booking.sequence ?? (await this.nextSequence(booking.merchantId));
    const sent = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: { $in: PAYABLE } },
        {
          $set: {
            sequence,
            status: instant ? "confirmed" : "requested",
            requestedAt: at,
            ...(instant
              ? { confirmedAt: at }
              : { respondBy: respondByFor(at, booking.startsAt) }),
          },
          $unset: { holdExpiresAt: 1, answerBy: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!sent) {
      return (await this.bookingModel.findById(booking._id).exec()) ?? booking;
    }
    if (instant) await this.money.keep(sent);
    await this.announce(sent, merchant);
    return sent;
  }

  /** Tells the shop about a new booking, and the customer when it's confirmed. */
  private async announce(
    booking: BookingDocument,
    merchant: Pick<UserDocument, "activeHoursSetup" | "businessName"> | null,
  ): Promise<void> {
    const zone = shopTimeZone(merchant);
    const when = bookingWhen(booking.startsAt, zone);
    const number = formatBookingNumber(booking.sequence);
    const who = booking.customerName || "A customer";
    const what = serviceSummary(booking.services);
    if (booking.status === "confirmed") {
      await this.notifier.bookingChanged(booking, {
        shop: [`New booking ${number}`, `${who} booked ${what} for ${when}.`],
        customer: [
          `Booking ${number} confirmed`,
          `${merchant?.businessName ?? "The shop"} has you down for ${when}.`,
        ],
      });
      return;
    }
    const respondBy = booking.respondBy
      ? bookingWhen(booking.respondBy, zone)
      : when;
    await this.notifier.bookingChanged(booking, {
      shop: [
        "New booking request",
        `${who} wants ${what} on ${when}. Accept or suggest another time by ${respondBy}.`,
      ],
    });
    await this.notifier.newRequest(booking, alertLine(booking, zone));
  }

  /** A payment Paystack says failed: the slot stays held a while longer. */
  async failPayment(reference: string, reason: string): Promise<void> {
    const failed = await this.bookingModel
      .findOneAndUpdate(
        {
          paystackReference: reference,
          status: { $in: ["held", "quoted"] },
          depositPaidAt: null,
        },
        {
          $set: { failureReason: reason },
          // At least ten more minutes, without cutting a longer hold short.
          $max: { holdExpiresAt: new Date(Date.now() + HOLD_MS) },
          $unset: { authorizationUrl: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (failed) await this.money.releaseHold(failed);
  }

  /** Gives back the part of the daily limit held while the payment ran. */
  releaseHold(booking: BookingDocument): Promise<void> {
    return this.money.releaseHold(booking);
  }

  async nextSequence(merchantId: Types.ObjectId): Promise<number> {
    const counter = await this.counterModel.findOneAndUpdate(
      { merchantId },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return counter.seq;
  }
}

function paidAtOf(data: PaystackPaymentData): Date {
  const at = data.paid_at ? new Date(data.paid_at) : new Date();
  return Number.isNaN(at.getTime()) ? new Date() : at;
}
