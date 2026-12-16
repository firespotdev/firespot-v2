import { createHash } from "crypto";

/** The day names opening and booking hours use, Sunday first. */
const WEEK = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Open times are offered every half hour from opening. */
export const SLOT_STEP_MINUTES = 30;

export interface DayHours {
  day: string;
  enabled: boolean;
  opensAt?: string;
  closesAt?: string;
  closesNextDay: boolean;
}

/** Time a booking, or a slot held while someone pays, keeps taken. */
export interface BusyBlock {
  start: Date;
  end: Date;
  /** The person attending, when one was picked. */
  staffKey?: string | null;
  /** Time the shop blocked off: nobody can be booked then. */
  blocksAll?: boolean;
}

export interface SlotQuery {
  /** The day to look at, YYYY-MM-DD in the shop's time zone. */
  date: string;
  days: DayHours[];
  timeZone: string;
  /** How long the customer is at the shop. Must end by closing. */
  lengthMinutes: number;
  /** How long the shop is taken, including the gap after the last service. */
  blockMinutes: number;
  /** How many customers the shop can serve at once. */
  capacity: number;
  /** The person the customer picked, if any. */
  staffKey?: string;
  busy: BusyBlock[];
  now: Date;
}

export interface TimedService {
  durationMinutes: number;
  gapMinutes?: number;
}

/**
 * How long a visit lasts and how long it keeps the shop taken. Gaps between
 * services are part of the visit; the gap after the last one only blocks.
 */
export function bookingLength(services: TimedService[]) {
  const blockMinutes = services.reduce(
    (sum, service) => sum + service.durationMinutes + (service.gapMinutes ?? 0),
    0,
  );
  const lastGap = services.at(-1)?.gapMinutes ?? 0;
  return { lengthMinutes: blockMinutes - lastGap, blockMinutes };
}

/** How far a time zone is ahead of UTC at a moment, in minutes. */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  const asUtc = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
  );
  return Math.round((asUtc - at.getTime()) / MINUTE_MS);
}

/** A wall-clock time on a date in a time zone, as a moment. */
export function zonedTime(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return new Date(guess.getTime() - offsetMinutes(guess, timeZone) * MINUTE_MS);
}

/** The calendar date some days after another, both YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Today's date in a time zone, YYYY-MM-DD. */
export function zonedDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

function weekday(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return WEEK[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/** When the shop takes bookings on a date, or null when it doesn't. */
function bookingWindow(query: SlotQuery) {
  const hours = query.days.find((entry) => entry.day === weekday(query.date));
  if (!hours?.enabled || !hours.opensAt || !hours.closesAt) return null;
  const opens = zonedTime(query.date, hours.opensAt, query.timeZone);
  const closeDate = hours.closesNextDay ? addDays(query.date, 1) : query.date;
  const closes = zonedTime(closeDate, hours.closesAt, query.timeZone);
  return closes > opens ? { opens, closes } : null;
}

const overlaps = (block: BusyBlock, start: Date, end: Date) =>
  block.start < end && block.end > start;

function hasRoom(query: SlotQuery, start: Date) {
  const end = new Date(start.getTime() + query.blockMinutes * MINUTE_MS);
  const clashing = query.busy.filter((block) => overlaps(block, start, end));
  if (clashing.some((block) => block.blocksAll)) return false;
  if (clashing.length >= Math.max(1, query.capacity)) return false;
  return (
    !query.staffKey ||
    !clashing.some((block) => block.staffKey === query.staffKey)
  );
}

/** The start times a customer can book on a date. */
export function openSlots(query: SlotQuery): Date[] {
  const window = bookingWindow(query);
  if (!window) return [];
  const lastStart = window.closes.getTime() - query.lengthMinutes * MINUTE_MS;
  const slots: Date[] = [];
  for (
    let at = window.opens.getTime();
    at <= lastStart;
    at += SLOT_STEP_MINUTES * MINUTE_MS
  ) {
    const start = new Date(at);
    if (start > query.now && hasRoom(query, start)) slots.push(start);
  }
  return slots;
}

/** The first open time from the query's date, looking a number of days ahead. */
export function nextOpenSlot(query: SlotQuery, days: number): Date | null {
  for (let offset = 0; offset < days; offset += 1) {
    const [first] = openSlots({ ...query, date: addDays(query.date, offset) });
    if (first) return first;
  }
  return null;
}

export interface PricedService {
  price: number;
  depositAmount?: number | null;
}

export interface DepositRule {
  amount: number;
  depositType: "FIXED" | "PERCENTAGE";
}

/**
 * What the customer pays to book. A service's own deposit replaces the
 * shop's rule for it; a fixed shop deposit is taken once per booking.
 */
export function bookingDeposit(
  services: PricedService[],
  rule: DepositRule | undefined,
): number {
  const total = services.reduce((sum, service) => sum + service.price, 0);
  const ruled = services.filter((service) => service.depositAmount == null);
  const own = services.reduce(
    (sum, service) => sum + (service.depositAmount ?? 0),
    0,
  );
  let shop = 0;
  if (rule && ruled.length > 0 && rule.amount > 0) {
    shop =
      rule.depositType === "FIXED"
        ? rule.amount
        : (ruled.reduce((sum, service) => sum + service.price, 0) *
            rule.amount) /
          100;
  }
  return Math.min(total, Math.round(own + shop));
}

/** The deposit on a price the shop quoted, by the shop's deposit rule. */
export function quoteDeposit(total: number, rule: DepositRule | undefined) {
  if (!rule || rule.amount <= 0) return 0;
  const deposit =
    rule.depositType === "FIXED" ? rule.amount : (total * rule.amount) / 100;
  return Math.min(total, Math.round(deposit));
}

/** A public id for a staff member that doesn't give away their number. */
export function staffKey(phoneNumber: string): string {
  return createHash("sha256").update(phoneNumber).digest("hex").slice(0, 12);
}

const HOUR_MS = 3_600_000;

/** Hours before the start a customer may cancel free; null when never free. */
export function freeCancelHours(
  setup?: {
    freeCancellations?: boolean;
    freeCancellationHours?: number;
  } | null,
): number | null {
  if (!setup?.freeCancellations) return null;
  return setup.freeCancellationHours ?? 24;
}

/** Inside the window: too late to cancel free or move without asking. */
export function insideWindow(
  startsAt: Date,
  now: Date,
  hours: number | null,
): boolean {
  return hours === null || startsAt.getTime() - now.getTime() < hours * HOUR_MS;
}
