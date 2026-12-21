import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Booking,
  type BookingDocument,
  TAKEN_STATES,
} from "../schemas/booking.schema";
import { BookingNotifier } from "./booking-notifier";
import { shortTime } from "./booking-reminders.service";
import { BookingShopService } from "./booking-shop.service";

const MINUTE_MS = 60_000;
const BATCH = 20;

/** Tells the next booked customer when the visit before theirs runs over. */
@Injectable()
export class BookingOverrunService {
  private readonly logger = new Logger(BookingOverrunService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly shops: BookingShopService,
    private readonly notifier: BookingNotifier,
  ) {}

  /** `booking` is the visit after its extra time was added. */
  async tellNext(booking: BookingDocument): Promise<void> {
    try {
      const shop = await this.shops.load(String(booking.merchantId));
      const next = await this.nextDelayed(booking, shop.capacity);
      if (!next) return;
      const late = Math.round(
        (booking.blockEndsAt.getTime() - next.startsAt.getTime()) / MINUTE_MS,
      );
      const name = shop.merchant.businessName?.trim() || "The shop";
      await this.notifier.remindCustomer(
        next,
        [
          `${name} is running late`,
          `Your ${shortTime(next.startsAt, shop.timeZone)} booking may start about ${late} minutes late.`,
        ],
        { type: "booking.running_over" },
      );
    } catch (error) {
      this.logger.warn(
        `Running over notice for ${String(booking._id)} failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * The first booking inside the extra time that can't start: it's with the
   * same person, or every place in the shop is taken when it begins.
   */
  private async nextDelayed(
    booking: BookingDocument,
    capacity: number,
  ): Promise<BookingDocument | null> {
    const planned = new Date(
      booking.blockEndsAt.getTime() -
        (booking.extendedMinutes ?? 0) * MINUTE_MS,
    );
    const inExtraTime = await this.bookingModel
      .find({
        _id: { $ne: booking._id },
        merchantId: booking.merchantId,
        status: "confirmed",
        startsAt: { $gte: planned, $lt: booking.blockEndsAt },
      })
      .sort({ startsAt: 1 })
      .limit(BATCH)
      .exec();
    for (const next of inExtraTime) {
      if (next.staffKey && next.staffKey === booking.staffKey) return next;
      const taken = await this.bookingModel
        .countDocuments({
          _id: { $ne: next._id },
          merchantId: booking.merchantId,
          status: { $in: TAKEN_STATES },
          startsAt: { $lte: next.startsAt },
          blockEndsAt: { $gt: next.startsAt },
        })
        .exec();
      if (taken >= capacity) return next;
    }
    return null;
  }
}
