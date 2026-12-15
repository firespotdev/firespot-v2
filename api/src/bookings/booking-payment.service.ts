import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { validatePaystackPaidValue } from "../payments/payment-validation";
import { SalesService } from "../sales/sales.service";
import {
  BookingCounter,
  BookingCounterDocument,
} from "../schemas/booking-counter.schema";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import type { PaystackPaymentData } from "../orders/order-payment.service";
import { HOLD_MS, respondByFor } from "./booking-view";

/** The Paystack reference prefix for booking deposits. */
export const BOOKING_REFERENCE_PREFIX = "BKG-";

/**
 * Turns a paid deposit into a booking request. Paystack redelivers webhooks
 * and the result page asks too, so every step is safe to run twice.
 */
@Injectable()
export class BookingPaymentService {
  private readonly logger = new Logger(BookingPaymentService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(BookingCounter.name)
    private readonly counterModel: Model<BookingCounterDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly sales: SalesService,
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
          status: { $in: ["held", "expired"] },
        },
        {
          $set: { depositPaidAt: paidAt, paystackReference: reference },
          $unset: { authorizationUrl: 1, failureReason: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!claimed) return this.bookingModel.findById(booking._id).exec();
    await this.releaseHold(claimed);
    return this.send(claimed, paidAt);
  }

  /**
   * Sends a held booking to the shop: it gets its number, and is confirmed
   * at once when the shop confirms bookings itself.
   */
  async send(booking: BookingDocument, at: Date): Promise<BookingDocument> {
    const merchant = await this.userModel
      .findById(booking.merchantId)
      .select("activeHoursSetup")
      .lean<Pick<UserDocument, "activeHoursSetup">>()
      .exec();
    const instant = Boolean(
      merchant?.activeHoursSetup?.appointmentAndReservation
        ?.instantConfirmation,
    );
    const sequence = await this.nextSequence(booking.merchantId);
    const sent = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, sequence: null },
        {
          $set: {
            sequence,
            status: instant ? "confirmed" : "requested",
            requestedAt: at,
            ...(instant
              ? { confirmedAt: at }
              : { respondBy: respondByFor(at, booking.startsAt) }),
          },
          $unset: { holdExpiresAt: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    return sent ?? (await this.bookingModel.findById(booking._id).exec()) ?? booking;
  }

  /** A payment Paystack says failed: the slot stays held a while longer. */
  async failPayment(reference: string, reason: string): Promise<void> {
    const failed = await this.bookingModel
      .findOneAndUpdate(
        { paystackReference: reference, status: "held", depositPaidAt: null },
        {
          $set: {
            failureReason: reason,
            holdExpiresAt: new Date(Date.now() + HOLD_MS),
          },
          $unset: { authorizationUrl: 1 },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (failed) await this.releaseHold(failed);
  }

  /** Gives back the part of the daily limit held while the payment ran. */
  async releaseHold(booking: BookingDocument): Promise<void> {
    const released = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, capReservationStatus: "active" },
        { $set: { capReservationStatus: "released" } },
      )
      .exec();
    if (!released) return;
    await this.sales
      .releaseOrderCollection(
        booking.merchantId,
        booking.capReservationDay,
        booking.capReservationAmount,
      )
      .catch((error) =>
        this.logger.error(`Could not release booking hold: ${error}`),
      );
  }

  private async nextSequence(merchantId: Types.ObjectId): Promise<number> {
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
