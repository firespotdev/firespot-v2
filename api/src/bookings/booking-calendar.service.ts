import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  BookingBlock,
  BookingBlockDocument,
} from "../schemas/booking-block.schema";
import {
  Booking,
  BookingDocument,
  type BookingState,
} from "../schemas/booking.schema";
import { addDays, zonedDate, zonedTime } from "./booking-rules";
import { BookingShopService } from "./booking-shop.service";

/** What the calendar shows: bookings that were or are going ahead. */
const DAY_STATES: BookingState[] = [
  "confirmed",
  "in_progress",
  "done",
  "no_show",
  "cancelled",
];
/** What makes a day busier on Pick a date. */
const MONTH_STATES: BookingState[] = [
  "confirmed",
  "in_progress",
  "done",
  "no_show",
];
const MINUTE_MS = 60_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface CalendarRow {
  _id: Types.ObjectId;
  sequence?: number;
  status: BookingState;
  startsAt: Date;
  endsAt: Date;
  customerName?: string;
  services: Array<{ name: string; imageUrl?: string }>;
  staffKey?: string;
  staffName?: string;
}

export interface BlockTimeInput {
  date: string;
  from?: string;
  to?: string;
  wholeDay?: boolean;
}

/** "Ngozi Umeh" → "Ngozi U.", as each calendar row names the customer. */
export function shortName(name?: string): string {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : (first ?? "");
}

/** The shop's day, week and month on the Calendar screen, and blocked time. */
@Injectable()
export class BookingCalendarService {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(BookingBlock.name)
    private readonly blockModel: Model<BookingBlockDocument>,
    private readonly shops: BookingShopService,
  ) {}

  /** Calendar / Day: each booking on a date, with who attends. */
  async day(merchantId: string, date: string) {
    if (!DATE.test(date)) throw new BadRequestException("Pick a valid date");
    const shop = await this.shops.load(merchantId);
    const merchant = new Types.ObjectId(merchantId);
    const from = zonedTime(date, "00:00", shop.timeZone);
    const to = zonedTime(addDays(date, 1), "00:00", shop.timeZone);
    const [rows, blocks] = await Promise.all([
      this.bookingModel
        .find({
          merchantId: merchant,
          status: { $in: DAY_STATES },
          startsAt: { $gte: from, $lt: to },
        })
        .sort({ startsAt: 1 })
        .select(
          "sequence status startsAt endsAt customerName services staffKey staffName",
        )
        .lean<CalendarRow[]>()
        .exec(),
      this.blockModel
        .find({
          merchantId: merchant,
          startsAt: { $lt: to },
          endsAt: { $gt: from },
        })
        .sort({ startsAt: 1 })
        .lean<
          Array<{
            _id: Types.ObjectId;
            startsAt: Date;
            endsAt: Date;
            wholeDay: boolean;
          }>
        >()
        .exec(),
    ]);
    const hasStaff = shop.staff.length > 0;
    return {
      date,
      timeZone: shop.timeZone,
      staff: shop.staff.map(({ key, name }) => ({ key, name })),
      bookings: rows.map((row) => ({
        id: String(row._id),
        sequence: row.sequence ?? null,
        status: row.status,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        title: row.services[0]?.name ?? "Booking",
        serviceCount: row.services.length,
        imageUrl: row.services[0]?.imageUrl ?? null,
        minutes: Math.round(
          (row.endsAt.getTime() - row.startsAt.getTime()) / MINUTE_MS,
        ),
        customer: shortName(row.customerName),
        staffKey: row.staffKey ?? null,
        staffName: row.staffName ?? null,
        needsSomeone: hasStaff && row.status === "confirmed" && !row.staffKey,
      })),
      blocks: blocks.map((block) => ({
        id: String(block._id),
        startsAt: block.startsAt,
        endsAt: block.endsAt,
        wholeDay: block.wholeDay,
      })),
    };
  }

  /** Pick a date: how busy each day of a month is. */
  async month(merchantId: string, month: string) {
    if (!MONTH.test(month)) throw new BadRequestException("Pick a valid month");
    const shop = await this.shops.load(merchantId);
    const first = `${month}-01`;
    const next = new Date(`${first}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const rows = await this.bookingModel
      .find({
        merchantId: new Types.ObjectId(merchantId),
        status: { $in: MONTH_STATES },
        startsAt: {
          $gte: zonedTime(first, "00:00", shop.timeZone),
          $lt: zonedTime(
            next.toISOString().slice(0, 10),
            "00:00",
            shop.timeZone,
          ),
        },
      })
      .select("status startsAt staffKey")
      .lean<Array<Pick<CalendarRow, "status" | "startsAt" | "staffKey">>>()
      .exec();
    const hasStaff = shop.staff.length > 0;
    const days = rows.reduce<
      Record<string, { count: number; needsSomeone: boolean }>
    >((acc, row) => {
      const date = zonedDate(row.startsAt, shop.timeZone);
      const day = acc[date] ?? { count: 0, needsSomeone: false };
      const needs = hasStaff && row.status === "confirmed" && !row.staffKey;
      return {
        ...acc,
        [date]: {
          count: day.count + 1,
          needsSomeone: day.needsSomeone || needs,
        },
      };
    }, {});
    return { month, days };
  }

  /** Block time: a From and To on a date, or the whole day. */
  async block(merchantId: string, input: BlockTimeInput, now = new Date()) {
    if (!DATE.test(input.date)) {
      throw new BadRequestException("Pick a valid date");
    }
    const shop = await this.shops.load(merchantId);
    const range = input.wholeDay
      ? {
          startsAt: zonedTime(input.date, "00:00", shop.timeZone),
          endsAt: zonedTime(addDays(input.date, 1), "00:00", shop.timeZone),
        }
      : this.range(input, shop.timeZone);
    if (range.endsAt <= now) {
      throw new BadRequestException("That time has already passed");
    }
    return this.blockModel.create({
      merchantId: new Types.ObjectId(merchantId),
      ...range,
      wholeDay: Boolean(input.wholeDay),
    });
  }

  private range(input: BlockTimeInput, timeZone: string) {
    if (
      !input.from ||
      !input.to ||
      !TIME.test(input.from) ||
      !TIME.test(input.to)
    ) {
      throw new BadRequestException("Pick a From and To time");
    }
    const startsAt = zonedTime(input.date, input.from, timeZone);
    const endsAt = zonedTime(input.date, input.to, timeZone);
    if (endsAt <= startsAt) {
      throw new BadRequestException("To must be after From");
    }
    return { startsAt, endsAt };
  }
}
