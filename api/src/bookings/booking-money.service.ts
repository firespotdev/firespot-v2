import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { RefundsService } from "../payment-cases/refunds.service";
import { SalesService } from "../sales/sales.service";
import { Booking, BookingDocument } from "../schemas/booking.schema";
import { BookingRefunder } from "./booking-refunder";
import { formatBookingNumber } from "./booking-view";

const BATCH = 50;

/**
 * Where a paid deposit ends up. It holds part of the shop's daily limit from
 * payment until the booking is confirmed, when it becomes a sale, or closed,
 * when it goes back to the customer.
 */
@Injectable()
export class BookingMoneyService {
  private readonly logger = new Logger(BookingMoneyService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly sales: SalesService,
    private readonly refunder: BookingRefunder,
    private readonly refunds: RefundsService,
  ) {}

  /** The deposit becomes the shop's sale. Safe to repeat. */
  async keep(booking: BookingDocument): Promise<void> {
    if (!booking.depositPaidAt || booking.deposit <= 0 || booking.saleId) {
      return;
    }
    try {
      const sale = await this.sales.recordBookingSale({
        id: booking._id,
        merchantId: booking.merchantId,
        total: booking.deposit,
        description: `Booking ${formatBookingNumber(booking.sequence) ?? ""} deposit`,
        completedAt: booking.depositPaidAt,
        customerUserId: booking.customerUserId,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        channel: booking.paymentChannel,
        paystackFee: booking.paystackFee,
        paystackReference: booking.paystackReference,
        paystackTransactionId: booking.paystackTransactionId,
        items: [
          {
            productId: "",
            productName: `Deposit for ${booking.services.map((service) => service.name).join(", ")}`,
            price: booking.deposit,
            quantity: 1,
          },
        ],
      });
      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { saleId: sale._id } },
      );
      // The sale now counts toward the daily limit, so the hold goes.
      await this.releaseHold(booking);
    } catch (error) {
      // The booking stays confirmed; the timer writes the sale again.
      this.logger.error(
        `Sale for booking ${String(booking._id)} failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * The deposit goes back to the customer: straight through Paystack before
   * it is a sale, through the sale once it is one. Safe to repeat.
   */
  async giveBack(booking: BookingDocument): Promise<void> {
    if (booking.saleId) {
      await this.throughSale(booking, booking.deposit, "policy");
      return;
    }
    await this.refunder.full(booking);
    await this.releaseHold(booking);
  }

  /** The shop gives back all or part of a deposit it kept. */
  refundKept(booking: BookingDocument, amount: number): Promise<void> {
    return this.throughSale(booking, amount, "shop");
  }

  /** A refund on the deposit's sale; it comes out of the shop's next payout. */
  private async throughSale(
    booking: BookingDocument,
    amount: number,
    by: "shop" | "policy",
  ): Promise<void> {
    if (!booking.saleId || booking.depositRefund || amount <= 0) return;
    const number = formatBookingNumber(booking.sequence) ?? "";
    const refund = await this.refunds.requestRefund(
      String(booking.merchantId),
      {
        saleId: String(booking.saleId),
        amountKobo: Math.round(amount * 100),
        idempotencyKey: `booking-deposit-${String(booking._id)}`,
        customerNote: `Deposit refund for booking ${number}`.trim(),
        merchantNote: undefined,
      },
    );
    await this.bookingModel.updateOne(
      { _id: booking._id, depositRefund: { $exists: false } },
      {
        $set: {
          depositRefund: {
            amount,
            refundId: refund._id,
            by,
            requestedAt: new Date(),
          },
        },
      },
    );
  }

  /** Gives back the part of the daily limit held for the deposit. */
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

  /** Confirmed bookings whose deposit sale didn't get written, for the timer. */
  async retryMissingSales(): Promise<void> {
    const missing = await this.bookingModel
      .find({
        status: "confirmed",
        depositPaidAt: { $exists: true },
        deposit: { $gt: 0 },
        saleId: { $exists: false },
      })
      .limit(BATCH)
      .exec();
    for (const booking of missing) await this.keep(booking);
  }
}
