import type {
  BookedService,
  BookingDocument,
  BookingState,
} from "../schemas/booking.schema";
import type { UserDocument } from "../schemas/user.schema";
import { splitBreakdown } from "../payments/fees";

/** How long the shop has to answer a request. */
export const RESPOND_WITHIN_MS = 4 * 60 * 60_000;
/** How long a slot is held while the customer pays. */
export const HOLD_MS = 10 * 60_000;
/** How long a customer has to answer a time the shop suggests. */
export const ANSWER_WITHIN_MS = 24 * 60 * 60_000;
const DEFAULT_TIME_ZONE = "Africa/Lagos";

/** The shop's time zone, Lagos when it hasn't set one. */
export function shopTimeZone(
  merchant?: Pick<UserDocument, "activeHoursSetup"> | null,
): string {
  return (
    merchant?.activeHoursSetup?.openingHours?.timezone || DEFAULT_TIME_ZONE
  );
}

/** "Thu 17 Dec, 10:00 AM" in the shop's time zone, for pushes. */
export function bookingWhen(at: Date, timeZone: string): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(at);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })}, ${time}`;
}

/** "Knotless braids" or "2 services". */
export function serviceSummary(
  services: Pick<BookedService, "name">[],
): string {
  return services.length === 1
    ? services[0].name
    : `${services.length} services`;
}

/** When the customer must answer a suggested time: a day, or the time itself. */
export function answerByFor(suggestedAt: Date, startsAt: Date): Date {
  return new Date(
    Math.min(suggestedAt.getTime() + ANSWER_WITHIN_MS, startsAt.getTime()),
  );
}

/** The booking number customers and shops see, e.g. BK3F. */
export function formatBookingNumber(sequence?: number): string | null {
  if (!sequence) return null;
  return `BK${sequence.toString(36).toUpperCase().padStart(2, "0")}`;
}

/** The state as the customer should see it: a lapsed hold has expired. */
export function bookingState(
  booking: Pick<BookingDocument, "status" | "holdExpiresAt">,
  now = new Date(),
): BookingState {
  if (
    booking.status === "held" &&
    booking.holdExpiresAt &&
    booking.holdExpiresAt <= now
  ) {
    return "expired";
  }
  return booking.status;
}

/** When the shop must answer: four hours, or the start if that's sooner. */
export function respondByFor(paidAt: Date, startsAt: Date): Date {
  return new Date(
    Math.min(paidAt.getTime() + RESPOND_WITHIN_MS, startsAt.getTime()),
  );
}

export interface BookingShopSummary {
  id: string;
  name?: string;
  slug?: string;
  imageUrl?: string;
  paystackChannels?: string[];
  /** "Lekki Phase 1": the shop's area. */
  area?: string;
  /** Street, area and state, for the map link. */
  address?: string;
}

export interface MainAddress {
  address?: string;
  city?: string;
  state?: string;
}

/** The shop's area and street address, from one saved address. */
export function shopPlace(main?: MainAddress | null): {
  area?: string;
  address?: string;
} {
  const area = main?.city?.trim() || main?.state?.trim() || undefined;
  const address = [main?.address, main?.city, main?.state]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");
  return { area, address: address || undefined };
}

export function bookingView(
  booking: BookingDocument,
  shop: BookingShopSummary,
) {
  return {
    id: String(booking._id),
    number: formatBookingNumber(booking.sequence),
    status: bookingState(booking),
    failureReason: booking.failureReason,
    merchant: shop,
    services: booking.services.map((service) => ({
      id: String(service.productId),
      name: service.name,
      imageUrl: service.imageUrl,
      price: service.price,
      durationMinutes: service.durationMinutes,
    })),
    staffName: booking.staffName ?? null,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    total: booking.total,
    deposit: booking.deposit,
    balance: booking.total - booking.deposit,
    holdExpiresAt: booking.holdExpiresAt,
    respondBy: booking.respondBy,
    depositPaidAt: booking.depositPaidAt,
    requestedAt: booking.requestedAt,
    confirmedAt: booking.confirmedAt,
    requestedStartsAt: booking.requestedStartsAt ?? null,
    suggestedAt: booking.suggestedAt ?? null,
    answerBy: booking.answerBy ?? null,
    declineReason: booking.declineReason ?? null,
    declineNote: booking.declineNote ?? null,
    closedBy: booking.closedBy ?? null,
    closedAt: booking.closedAt ?? null,
    refund: booking.refund
      ? { status: booking.refund.status, amount: booking.refund.amount }
      : null,
    paymentChannel: booking.paymentChannel ?? null,
    createdAt: booking.createdAt,
  };
}

/** What the shop sees: the customer, and what the deposit pays out. */
export function shopBookingView(
  booking: BookingDocument,
  shop: BookingShopSummary,
  extra: { bookings?: number; clashes?: number | null } = {},
) {
  const kept = ["requested", "confirmed", "suggested"].includes(
    bookingState(booking),
  );
  return {
    ...bookingView(booking, shop),
    customer: {
      id: String(booking.customerUserId),
      name: booking.customerName ?? null,
      phone: booking.customerPhone,
      /** Other confirmed bookings this customer has made with the shop. */
      bookings: extra.bookings ?? 0,
    },
    /** Other bookings at the same time, while the shop still has to answer. */
    calendar:
      extra.clashes === undefined || extra.clashes === null
        ? null
        : { clashes: extra.clashes },
    payout:
      kept && booking.depositPaidAt
        ? splitBreakdown(booking.deposit, booking.paystackFee).net
        : 0,
  };
}

export type ShopBookingView = ReturnType<typeof shopBookingView>;

export type BookingView = ReturnType<typeof bookingView>;
