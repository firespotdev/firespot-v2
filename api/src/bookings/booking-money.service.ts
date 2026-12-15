import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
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

  /** The deposit goes back to the customer. Safe to repeat. */
  async giveBack(booking: BookingDocument): Promise<void> {
    await this.refunder.full(booking);
    await this.releaseHold(booking);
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
