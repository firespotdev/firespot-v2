import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Booking,
  BookingDocument,
  BookingRefund,
} from "../schemas/booking.schema";
import { PaystackService } from "../users/services/paystack.service";
import { formatBookingNumber } from "./booking-view";

const BATCH = 50;
const MAX_TRIES = 5;

/** Paystack's refund statuses that mean the money has gone back, or won't. */
const REFUND_DONE = new Set(["processed"]);
const REFUND_FAILED = new Set(["failed", "reversed"]);

/** States whose paid deposit goes back to the customer. */
export const REFUNDED_STATES = ["declined", "unanswered"] as const;

/**
 * Sends a closed booking's deposit back through Paystack. Safe to repeat:
 * a refund that is sent or done is never sent again.
 */
@Injectable()
export class BookingRefunder {
  private readonly logger = new Logger(BookingRefunder.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly paystack: PaystackService,
  ) {}

  async full(booking: BookingDocument): Promise<void> {
    const current = booking.refund;
    if (!booking.depositPaidAt || booking.deposit <= 0) return;
    if (!booking.paystackReference || current?.status === "processed") return;
    if (current?.status === "pending" && current.paystackRefundId) return;
    const tries = (current?.tries ?? 0) + 1;
    const amount = booking.deposit;
    try {
      const refund = await this.paystack.createRefund({
        transaction: booking.paystackReference,
        amount: Math.round(amount * 100),
        customerNote:
          `Deposit refund for booking ${formatBookingNumber(booking.sequence) ?? ""}`.trim(),
      });
      await this.save(booking, {
        status: REFUND_DONE.has(refund.status) ? "processed" : "pending",
        amount,
        paystackRefundId: refund.id,
        requestedAt: new Date(),
        tries,
      });
    } catch (error) {
      const message = (error as Error).message;
      this.logger.error(
        `Refund for booking ${String(booking._id)} failed: ${message}`,
      );
      await this.save(booking, {
        status: "failed",
        amount,
        requestedAt: new Date(),
        error: message,
        tries,
      });
    }
  }

  async retryFailed(): Promise<void> {
    const failed = await this.bookingModel
      .find({
        status: { $in: REFUNDED_STATES },
        "refund.status": "failed",
        "refund.tries": { $lt: MAX_TRIES },
      })
      .limit(BATCH)
      .exec();
    for (const booking of failed) await this.full(booking);
  }

  /** Paystack's word on a deposit refund, from refund.* webhooks. */
  async handleWebhook(
    event: string,
    data: { id?: number; transaction?: { reference?: string } | number },
  ): Promise<void> {
    const status = event.replace("refund.", "");
    const next = REFUND_DONE.has(status)
      ? "processed"
      : REFUND_FAILED.has(status)
        ? "failed"
        : null;
    if (!next) return;
    if (data?.id) {
      await this.bookingModel.updateOne(
        { "refund.paystackRefundId": data.id },
        { $set: { "refund.status": next } },
      );
      return;
    }
    const reference =
      typeof data?.transaction === "object"
        ? data.transaction.reference
        : undefined;
    if (!reference) return;
    await this.bookingModel.updateOne(
      { paystackReference: reference, refund: { $exists: true } },
      { $set: { "refund.status": next } },
    );
  }

  private async save(booking: BookingDocument, value: BookingRefund) {
    await this.bookingModel.updateOne(
      { _id: booking._id },
      { $set: { refund: value } },
    );
  }
}
