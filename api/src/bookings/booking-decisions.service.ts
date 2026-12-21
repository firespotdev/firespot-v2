import { ConflictException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Booking,
  BookingDocument,
  type DeclineReason,
} from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { naira } from "../orders/order-payment.service";
import { BookingMoneyService } from "./booking-money.service";
import { BookingNotifier, type BookingMessage } from "./booking-notifier";
import { bookingLength } from "./booking-rules";
import { BookingShopService } from "./booking-shop.service";
import {
  answerByFor,
  bookingWhen,
  formatBookingNumber,
  shopTimeZone,
} from "./booking-view";

const MINUTE_MS = 60_000;
const BATCH = 50;

const ANSWERED = "This request was already answered";

/** What the customer reads when the shop declines. */
export const DECLINE_REASON_TEXT: Record<DeclineReason, string> = {
  fully_booked: "Fully booked that day",
  staff_unavailable: "Stylist not available",
  unclear: "Request is unclear",
  other: "Other",
};

interface ShopName {
  name: string;
  zone: string;
}

/**
 * The answers that move a booking request on: the shop accepts, declines or
 * suggests another time; the customer takes or turns down that time; and a
 * request nobody answers in time closes on its own. Each moves only from the
 * state it expects, so a double tap or a race changes nothing twice.
 */
@Injectable()
export class BookingDecisionsService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly shops: BookingShopService,
    private readonly money: BookingMoneyService,
    private readonly notifier: BookingNotifier,
  ) {}

  async accept(booking: BookingDocument, now = new Date()) {
    const accepted = await this.move(
      booking,
      { status: "requested", respondBy: { $gt: now } },
      { $set: { status: "confirmed", confirmedAt: now } },
    );
    await this.money.keep(accepted);
    const shop = await this.shopName(accepted);
    await this.notifier.bookingChanged(accepted, {
      customer: [
        `Booking ${number(accepted)} confirmed`,
        `${shop.name} accepted. See you ${bookingWhen(accepted.startsAt, shop.zone)}.`,
      ],
    });
    return accepted;
  }

  async decline(
    booking: BookingDocument,
    reason: DeclineReason,
    note?: string,
    now = new Date(),
  ) {
    const declined = await this.move(
      booking,
      { status: { $in: ["requested", "asked"] } },
      {
        $set: {
          status: "declined",
          declineReason: reason,
          ...(note ? { declineNote: note } : {}),
          closedBy: "shop",
          closedAt: now,
        },
        $unset: { respondBy: 1 },
      },
    );
    await this.money.giveBack(declined);
    const shop = await this.shopName(declined);
    await this.notifier.bookingChanged(declined, {
      customer: [
        `${booking.status === "asked" ? "Quote request" : "Booking"} ${number(declined)} declined`,
        `${shop.name} can't take this booking: ${DECLINE_REASON_TEXT[reason]}.${refundLine(declined)}`,
      ],
    });
    return declined;
  }

  /**
   * Moves a request, or a confirmed booking, to another free time; the
   * customer then answers.
   */
  async suggest(booking: BookingDocument, startsAt: Date, now = new Date()) {
    if (booking.status !== "requested" && booking.status !== "confirmed") {
      throw new ConflictException(ANSWERED);
    }
    if (startsAt.getTime() === booking.startsAt.getTime()) {
      throw new ConflictException("Pick a different time");
    }
    const shop = await this.shops.load(String(booking.merchantId));
    const times = await this.freeTimes(shop, booking, startsAt);
    const suggested = await this.move(
      booking,
      { status: booking.status },
      {
        $set: {
          status: "suggested",
          requestedStartsAt: booking.startsAt,
          ...times,
          suggestedAt: now,
          answerBy: answerByFor(now, startsAt),
        },
        $unset: { respondBy: 1, timeChange: 1 },
      },
    );
    const name = shop.merchant.businessName ?? "The shop";
    await this.notifier.bookingChanged(suggested, {
      customer: [
        "New time suggested",
        `${name} can't do ${bookingWhen(booking.startsAt, shop.timeZone)}. They suggested ${bookingWhen(startsAt, shop.timeZone)}. Answer by ${bookingWhen(suggested.answerBy, shop.timeZone)}.`,
      ],
    });
    return suggested;
  }

  /**
   * The customer takes the suggested time, or another free time on the same
   * sheet, or turns it down.
   */
  async answer(
    booking: BookingDocument,
    accept: boolean,
    now = new Date(),
    startsAt?: Date,
  ) {
    const expected = { status: "suggested", answerBy: { $gt: now } };
    const who = booking.customerName || "The customer";
    if (accept) {
      const moved =
        startsAt && startsAt.getTime() !== booking.startsAt.getTime()
          ? await this.freeTimes(
              await this.shops.load(String(booking.merchantId)),
              booking,
              startsAt,
            )
          : {};
      const confirmed = await this.move(booking, expected, {
        $set: { status: "confirmed", confirmedAt: now, ...moved },
        // A new time starts the reminders again.
        $unset: { answerBy: 1, remindedDayAt: 1, remindedSoonAt: 1 },
      });
      await this.money.keep(confirmed);
      const shop = await this.shopName(confirmed);
      await this.notifier.bookingChanged(confirmed, {
        shop: [
          `Booking ${number(confirmed)} confirmed`,
          `${who} took the new time, ${bookingWhen(confirmed.startsAt, shop.zone)}.`,
        ],
        customer: [
          `Booking ${number(confirmed)} confirmed`,
          `See you ${bookingWhen(confirmed.startsAt, shop.zone)} at ${shop.name}.`,
        ],
      });
      return confirmed;
    }
    const declined = await this.move(booking, expected, {
      $set: { status: "declined", closedBy: "customer", closedAt: now },
      $unset: { answerBy: 1 },
    });
    await this.money.giveBack(declined);
    await this.notifier.bookingChanged(declined, {
      shop: [
        `Booking ${number(declined)} closed`,
        `${who} turned down the new time. The deposit goes back to them.`,
      ],
    });
    return declined;
  }

  /** The new start, end and blocked-until times, once the calendar is free. */
  async freeTimes(
    shop: Awaited<ReturnType<BookingShopService["load"]>>,
    booking: BookingDocument,
    startsAt: Date,
  ) {
    const services = booking.services.map((service) => ({
      _id: service.productId,
      name: service.name,
      price: service.price,
      durationMinutes: service.durationMinutes,
      gapMinutes: service.gapMinutes,
    }));
    await this.shops.assertOpen(shop, services, startsAt, staffOf(booking), {
      exceptBookingId: booking._id,
    });
    const { lengthMinutes, blockMinutes } = bookingLength(services);
    return {
      startsAt,
      endsAt: new Date(startsAt.getTime() + lengthMinutes * MINUTE_MS),
      blockEndsAt: new Date(startsAt.getTime() + blockMinutes * MINUTE_MS),
    };
  }

  /** Requests and suggested times nobody answered in time close, refunded. */
  async closeUnanswered(now = new Date()): Promise<void> {
    const due = await this.bookingModel
      .find({
        $or: [
          { status: "requested", respondBy: { $lte: now } },
          { status: "suggested", answerBy: { $lte: now } },
          { status: "asked", respondBy: { $lte: now } },
          { status: "quoted", answerBy: { $lte: now } },
        ],
      })
      .limit(BATCH)
      .exec();
    for (const booking of due) await this.closeOne(booking, now);
  }

  private async closeOne(booking: BookingDocument, now: Date) {
    const fromShop = SHOP_ANSWERS.includes(booking.status);
    const due = fromShop ? "respondBy" : "answerBy";
    const closed = await this.bookingModel
      .findOneAndUpdate(
        { _id: booking._id, status: booking.status, [due]: { $lte: now } },
        {
          $set: {
            status: "unanswered",
            closedBy: fromShop ? "shop" : "customer",
            closedAt: now,
          },
        },
        { returnDocument: "after" },
      )
      .exec();
    if (!closed) return;
    await this.money.giveBack(closed);
    const shop = await this.shopName(closed);
    await this.notifier.bookingChanged(
      closed,
      closedMessages(booking.status, closed, shop.name),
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
    if (!moved) throw new ConflictException(ANSWERED);
    return moved;
  }

  private async shopName(booking: BookingDocument): Promise<ShopName> {
    const merchant = await this.userModel
      .findById(booking.merchantId)
      .select("businessName activeHoursSetup")
      .lean<Pick<UserDocument, "businessName" | "activeHoursSetup">>()
      .exec();
    return {
      name: merchant?.businessName ?? "The shop",
      zone: shopTimeZone(merchant),
    };
  }
}

const number = (booking: BookingDocument) =>
  formatBookingNumber(booking.sequence) ?? "";

const staffOf = (booking: BookingDocument) =>
  booking.staffKey
    ? { key: booking.staffKey, name: booking.staffName ?? "" }
    : null;

/** States in which the shop owes the next answer. */
const SHOP_ANSWERS: string[] = ["requested", "asked"];

/** What each side is told when a booking closes for want of an answer. */
function closedMessages(
  was: string,
  closed: BookingDocument,
  shop: string,
): { customer: BookingMessage; shop: BookingMessage } {
  const n = number(closed);
  const who = closed.customerName || "The customer";
  switch (was) {
    case "requested":
      return {
        customer: [
          `Booking ${n} expired`,
          `${shop} didn't answer in time.${refundLine(closed)}`,
        ],
        shop: [
          `Request ${n} expired`,
          "It wasn't answered within 4 hours, so the deposit went back.",
        ],
      };
    case "asked":
      return {
        customer: [
          `Quote request ${n} expired`,
          `${shop} didn't send a price in time.`,
        ],
        shop: [
          `Quote request ${n} expired`,
          "It wasn't priced within 24 hours.",
        ],
      };
    case "quoted":
      return {
        customer: [`Quote ${n} expired`, "You didn't pay the deposit in time."],
        shop: [`Quote ${n} expired`, `${who} didn't pay the deposit in time.`],
      };
    default:
      return {
        customer: [
          `Booking ${n} closed`,
          `You didn't answer the new time.${refundLine(closed)}`,
        ],
        shop: [
          `Booking ${n} closed`,
          "The customer didn't answer your new time, so the deposit went back.",
        ],
      };
  }
}

function refundLine(booking: BookingDocument): string {
  return booking.depositPaidAt && booking.deposit > 0
    ? ` Your ${naira(booking.deposit)} deposit is on its way back.`
    : "";
}
