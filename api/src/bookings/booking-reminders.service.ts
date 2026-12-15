import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Booking, type BookingDocument } from "../schemas/booking.schema";
import { User, UserDocument } from "../schemas/user.schema";
import { BookingNotifier, type BookingMessage } from "./booking-notifier";
import { DEFAULT_TIME_ZONE } from "./booking-view";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const BATCH = 50;

/** Fields that mark a message as sent, so each goes out once. */
type SentFlag =
  "remindedDayAt" | "remindedSoonAt" | "lateNoticeAt" | "feedbackAskedAt";

interface ShopNaming {
  name: string;
  timeZone: string;
}

/** "Braids", "Braids and pedicure", "Braids, pedicure and nails". */
export function servicesSentence(services: Array<{ name: string }>): string {
  const names = services.map((service, i) =>
    i === 0 ? service.name : service.name.toLowerCase(),
  );
  if (names.length < 2) return names[0] ?? "Your booking";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "10 AM" on the hour, else "9:30 AM", in the shop's time zone. */
export function shortTime(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  return parts.replace(":00", "");
}

const dayOf = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);

/** "today" or "tomorrow", as the customer would say it in the shop's town. */
function dayWord(at: Date, now: Date, timeZone: string): string {
  return dayOf(at, timeZone) === dayOf(now, timeZone) ? "today" : "tomorrow";
}

const site = () =>
  (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(/\/+$/, "");

/**
 * Messages to the customer around a booking, by push and SMS: a reminder
 * the day before and 2 hours before, a note when they're 10 minutes late,
 * and a feedback ask the day after the visit.
 */
@Injectable()
export class BookingRemindersService {
  private readonly logger = new Logger(BookingRemindersService.name);

  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly notifier: BookingNotifier,
  ) {}

  async run(now = new Date()): Promise<void> {
    await this.remindDayBefore(now);
    await this.remindSoon(now);
    await this.tellLate(now);
    await this.askFeedback(now);
  }

  /** 24 hours ahead, unless it's already within the 2-hour reminder. */
  remindDayBefore(now: Date): Promise<void> {
    const ahead = (ms: number) => new Date(now.getTime() + ms);
    return this.sweep(
      "remindedDayAt",
      now,
      {
        status: "confirmed",
        startsAt: { $gt: ahead(2 * HOUR_MS), $lte: ahead(DAY_MS) },
      },
      (booking, shop) => this.reminder(booking, shop, now),
    );
  }

  remindSoon(now: Date): Promise<void> {
    return this.sweep(
      "remindedSoonAt",
      now,
      {
        status: "confirmed",
        startsAt: { $gt: now, $lte: new Date(now.getTime() + 2 * HOUR_MS) },
      },
      (booking, shop) => this.reminder(booking, shop, now),
    );
  }

  /** 10 minutes late, until the shop may mark a no-show at 30. */
  tellLate(now: Date): Promise<void> {
    const ago = (ms: number) => new Date(now.getTime() - ms);
    return this.sweep(
      "lateNoticeAt",
      now,
      {
        status: "confirmed",
        startsAt: { $lte: ago(10 * MINUTE_MS), $gt: ago(30 * MINUTE_MS) },
      },
      (booking, shop) => [
        [
          `${shop.name} is waiting for you`,
          `Your booking was at ${shortTime(booking.startsAt, shop.timeZone)}.${pinLine(booking, " ")}`,
        ],
        { type: "booking.reminder" },
      ],
    );
  }

  /** The day after the visit; a week on, it's too late to ask. */
  askFeedback(now: Date): Promise<void> {
    const ago = (ms: number) => new Date(now.getTime() - ms);
    return this.sweep(
      "feedbackAskedAt",
      now,
      { status: "done", doneAt: { $lte: ago(DAY_MS), $gt: ago(7 * DAY_MS) } },
      (booking, shop) => [
        [`How was your visit to ${shop.name}?`, "Rate your experience"],
        {
          type: "booking.feedback",
          link: `${site()}/activity/bookings/${String(booking._id)}/feedback`,
        },
      ],
    );
  }

  // ---- helpers --------------------------------------------------------

  private reminder(
    booking: BookingDocument,
    shop: ShopNaming,
    now: Date,
  ): [BookingMessage, { type: string }] {
    const when = `${dayWord(booking.startsAt, now, shop.timeZone)} at ${shortTime(booking.startsAt, shop.timeZone)}`;
    return [
      [`${servicesSentence(booking.services)} ${when}`, pinLine(booking)],
      { type: "booking.reminder" },
    ];
  }

  /** Finds bookings due a message, claims each once, then sends it. */
  private async sweep(
    flag: SentFlag,
    now: Date,
    filter: Record<string, unknown>,
    compose: (
      booking: BookingDocument,
      shop: ShopNaming,
    ) => [BookingMessage, { type: string; link?: string }],
  ): Promise<void> {
    const due = await this.bookingModel
      .find({ ...filter, [flag]: null })
      .select("+pin")
      .limit(BATCH)
      .exec();
    for (const booking of due) {
      const claimed = await this.bookingModel
        .findOneAndUpdate(
          { _id: booking._id, [flag]: null },
          { $set: { [flag]: now } },
        )
        .exec();
      if (!claimed) continue;
      try {
        const [message, options] = compose(booking, await this.shop(booking));
        await this.notifier.remindCustomer(booking, message, options);
      } catch (error) {
        this.logger.warn(
          `Booking ${flag} for ${String(booking._id)} failed: ${(error as Error).message}`,
        );
      }
    }
  }

  private async shop(booking: BookingDocument): Promise<ShopNaming> {
    const merchant = await this.userModel
      .findById(booking.merchantId)
      .select("businessName activeHoursSetup.openingHours.timezone")
      .lean<{
        businessName?: string;
        activeHoursSetup?: { openingHours?: { timezone?: string } };
      }>()
      .exec();
    return {
      name: merchant?.businessName || "The shop",
      timeZone:
        merchant?.activeHoursSetup?.openingHours?.timezone || DEFAULT_TIME_ZONE,
    };
  }
}

/** "Your PIN is 7314"; nothing for a booking made before PINs. */
function pinLine(booking: BookingDocument, lead = ""): string {
  return booking.pin ? `${lead}Your PIN is ${booking.pin}` : "";
}
