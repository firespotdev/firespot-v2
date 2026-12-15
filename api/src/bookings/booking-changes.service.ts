import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { naira } from "../orders/order-payment.service";
import {
  Booking,
  BookingDocument,
  type ShopCancelReason,
} from "../schemas/booking.schema";
import { BookingDecisionsService } from "./booking-decisions.service";
import { BookingMoneyService } from "./booking-money.service";
import { BookingNotifier } from "./booking-notifier";
import { freeCancelHours, insideWindow } from "./booking-rules";
import {
  BookingShopService,
  type BookingShop,
  type StaffChoice,
} from "./booking-shop.service";
import { bookingWhen, formatBookingNumber } from "./booking-view";

const LOCKED = "This booking can't be changed now";

/** What the customer reads when the shop cancels. */
export const SHOP_CANCEL_TEXT: Record<ShopCancelReason, string> = {
  not_available: "they're not available",
  fully_booked: "they're fully booked that day",
  service_dropped: "they don't offer the service any more",
  customer_asked: "you asked them to",
  other: "they can't take it",
};

/** Reminders and notices that belong to the old time. */
const TIME_FLAGS = {
  remindedDayAt: 1,
  remindedSoonAt: 1,
  lateNoticeAt: 1,
  timeChange: 1,
};

/**
 * Changes to a confirmed booking: the customer cancels or moves it, the
 * shop answers a late move, cancels, refunds a deposit it kept, or changes
 * who attends. Each moves only from the state it expects.
 */
@Injectable()
export class BookingChangesService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    private readonly shops: BookingShopService,
    private readonly decisions: BookingDecisionsService,
    private readonly money: BookingMoneyService,
    private readonly notifier: BookingNotifier,
  ) {}

  /** Free outside the shop's window; inside it the shop keeps the deposit. */
  async customerCancel(booking: BookingDocument, now = new Date()) {
    const shop = await this.shops.load(String(booking.merchantId));
    const kept =
      booking.deposit > 0 &&
      Boolean(booking.depositPaidAt) &&
      insideWindow(booking.startsAt, now, freeCancelHours(shop.setup));
    const cancelled = await this.move(
      booking,
      { status: "confirmed" },
      {
        $set: {
          status: "cancelled",
          closedBy: "customer",
          closedAt: now,
          depositKept: kept,
        },
        $unset: { timeChange: 1 },
      },
    );
    if (!kept) await this.money.giveBack(cancelled);
    const who = booking.customerName || "The customer";
    await this.notifier.bookingChanged(cancelled, {
      shop: [
        `Booking ${number(cancelled)} cancelled`,
        kept
          ? `${who} cancelled inside your window. You keep the ${naira(cancelled.deposit)} deposit.`
          : `${who} cancelled. Their deposit goes back to them.`,
      ],
    });
    return cancelled;
  }

  /** Moves at once outside the window; inside it the shop decides. */
  async customerChangeTime(
    booking: BookingDocument,
    startsAt: Date,
    now = new Date(),
  ) {
    if (booking.status !== "confirmed") throw new ConflictException(LOCKED);
    if (startsAt.getTime() === booking.startsAt.getTime()) {
      throw new ConflictException("Pick a different time");
    }
    const shop = await this.shops.load(String(booking.merchantId));
    const times = await this.decisions.freeTimes(shop, booking, startsAt);
    const ask = insideWindow(
      booking.startsAt,
      now,
      freeCancelHours(shop.setup),
    );
    const who = booking.customerName || "The customer";
    const name = shopName(shop);
    if (ask) {
      const asked = await this.move(
        booking,
        { status: "confirmed" },
        { $set: { timeChange: { ...times, requestedAt: now } } },
      );
      await this.notifier.bookingChanged(asked, {
        shop: [
          `${who} asked for a new time`,
          `They'd like ${bookingWhen(startsAt, shop.timeZone)} instead. It's inside your window, so you decide.`,
        ],
      });
      return asked;
    }
    const moved = await this.move(
      booking,
      { status: "confirmed" },
      { $set: times, $unset: TIME_FLAGS },
    );
    await this.notifier.bookingChanged(moved, {
      shop: [
        `Booking ${number(moved)} moved`,
        `${who} moved it to ${bookingWhen(startsAt, shop.timeZone)}.`,
      ],
      customer: [
        `Booking ${number(moved)} moved`,
        `See you ${bookingWhen(startsAt, shop.timeZone)} at ${name}.`,
      ],
    });
    return moved;
  }

  /** The shop takes the time the customer asked for, or keeps the old one. */
  async answerTimeChange(booking: BookingDocument, accept: boolean) {
    const asked = booking.timeChange;
    if (booking.status !== "confirmed" || !asked) {
      throw new ConflictException("There's no new time to answer");
    }
    const shop = await this.shops.load(String(booking.merchantId));
    const expected = {
      status: "confirmed",
      "timeChange.requestedAt": asked.requestedAt,
    };
    if (!accept) {
      const kept = await this.move(booking, expected, {
        $unset: { timeChange: 1 },
      });
      await this.notifier.bookingChanged(kept, {
        customer: [
          `Booking ${number(kept)} stays as it was`,
          `${shopName(shop)} kept ${bookingWhen(kept.startsAt, shop.timeZone)}.`,
        ],
      });
      return kept;
    }
    const times = await this.decisions.freeTimes(shop, booking, asked.startsAt);
    const moved = await this.move(booking, expected, {
      $set: times,
      $unset: TIME_FLAGS,
    });
    await this.notifier.bookingChanged(moved, {
      customer: [
        `Booking ${number(moved)} moved`,
        `${shopName(shop)} accepted. See you ${bookingWhen(moved.startsAt, shop.timeZone)}.`,
      ],
    });
    return moved;
  }

  /** The shop calls it off; the deposit goes back in full. */
  async shopCancel(
    booking: BookingDocument,
    reason: ShopCancelReason,
    now = new Date(),
  ) {
    const cancelled = await this.move(
      booking,
      { status: "confirmed" },
      {
        $set: {
          status: "cancelled",
          closedBy: "shop",
          closedAt: now,
          cancelReason: reason,
        },
        $unset: { timeChange: 1 },
      },
    );
    await this.money.giveBack(cancelled);
    const shop = await this.shops.load(String(booking.merchantId));
    const back =
      cancelled.depositPaidAt && cancelled.deposit > 0
        ? ` Your ${naira(cancelled.deposit)} deposit is on its way back.`
        : "";
    await this.notifier.bookingChanged(cancelled, {
      customer: [
        `Booking ${number(cancelled)} cancelled`,
        `${shopName(shop)} cancelled because ${SHOP_CANCEL_TEXT[reason]}.${back}`,
      ],
    });
    return cancelled;
  }

  /** All or part of a deposit the shop kept after a late cancel or no-show. */
  async refundKept(booking: BookingDocument, amount: number) {
    const kept =
      booking.status === "no_show" ||
      (booking.status === "cancelled" && booking.depositKept);
    if (!kept || !booking.saleId) {
      throw new BadRequestException("Only a deposit you kept can be refunded");
    }
    if (booking.depositRefund) {
      throw new ConflictException("This deposit was already refunded");
    }
    if (!(amount > 0) || amount > booking.deposit) {
      throw new BadRequestException(
        `Enter an amount up to ${naira(booking.deposit)}`,
      );
    }
    await this.money.refundKept(booking, amount);
    const shop = await this.shops.load(String(booking.merchantId));
    await this.notifier.bookingChanged(booking, {
      customer: [
        `Refund for booking ${number(booking)}`,
        `${shopName(shop)} is refunding ${naira(amount)} to how you paid.`,
      ],
    });
    return booking;
  }

  /** Someone free at that time takes it, or anyone free on the day. */
  async reassign(booking: BookingDocument, person: StaffChoice | null) {
    if (!["requested", "confirmed", "suggested"].includes(booking.status)) {
      throw new ConflictException(LOCKED);
    }
    if (!person) {
      return this.move(
        booking,
        { status: booking.status },
        { $unset: { staffKey: 1, staffName: 1 } },
      );
    }
    const shop = await this.shops.load(String(booking.merchantId));
    await this.shops
      .assertOpen(shop, serviceRows(booking), booking.startsAt, person, {
        exceptBookingId: booking._id,
        asOf: booking.startsAt,
      })
      .catch(() => {
        throw new ConflictException(`${person.name} is busy then`);
      });
    return this.move(
      booking,
      { status: booking.status },
      { $set: { staffKey: person.key, staffName: person.name } },
    );
  }

  private async move(
    booking: BookingDocument,
    expected: Record<string, unknown>,
    update: Record<string, unknown>,
  ): Promise<BookingDocument> {
    const moved = await this.bookingModel
      .findOneAndUpdate({ _id: booking._id, ...expected }, update, {
        returnDocument: "after",
      })
      .exec();
    if (!moved) throw new ConflictException(LOCKED);
    return moved;
  }
}

const number = (booking: BookingDocument) =>
  formatBookingNumber(booking.sequence) ?? "";

const shopName = (shop: BookingShop) =>
  shop.merchant.businessName ?? "The shop";

function serviceRows(booking: BookingDocument) {
  return booking.services.map((service) => ({
    _id: service.productId,
    name: service.name,
    price: service.price,
    durationMinutes: service.durationMinutes,
    gapMinutes: service.gapMinutes,
  }));
}
