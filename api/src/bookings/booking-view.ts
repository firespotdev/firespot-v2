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
/** How long a time the shop booked is held while the customer pays the link. */
export const LINK_HOLD_MS = 4 * 60 * 60_000;
/** How long a customer has to answer a time the shop suggests. */
export const ANSWER_WITHIN_MS = 24 * 60 * 60_000;
export const DEFAULT_TIME_ZONE = "Africa/Lagos";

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
  /** Hours before the start a customer can cancel free; null when never. */
  freeCancelHours?: number | null;
}

/** Where a deposit refund through its sale stands. */
export type DepositRefundStatus = "pending" | "processed" | "failed";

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

/** The shop's check-in page, opened by the customer's arrival QR. */
export function checkInUrl(bookingId: string, token: string): string {
  const site = (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(
    /\/+$/,
    "",
  );
  return `${site}/bookings/${bookingId}/check-in?code=${encodeURIComponent(token)}`;
}

/** Where the customer pays the balance the shop asked for. */
export function balancePayUrl(bookingId: string): string {
  const site = (process.env.FRONTEND_URL || "https://lite.firespot.co").replace(
    /\/+$/,
    "",
  );
  return `${site}/activity/bookings/${bookingId}/balance`;
}

type DayFields = Pick<
  BookingDocument,
  "total" | "deposit" | "depositPaidAt" | "balancePayments"
>;

/** What the customer has paid towards the balance on the day. */
export function balancePaid(booking: Pick<BookingDocument, "balancePayments">) {
  return (booking.balancePayments ?? []).reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
}

/** What's still to pay: the total less the deposit and the balance paid. */
export function balanceDue(booking: DayFields): number {
  const deposit = booking.depositPaidAt ? booking.deposit : 0;
  return Math.max(0, booking.total - deposit - balancePaid(booking));
}

/** The sale a finished visit is rated against: the deposit's, else the first balance payment's. */
function feedbackSale(
  booking: Pick<BookingDocument, "status" | "saleId" | "balancePayments">,
): string | null {
  if (booking.status !== "done") return null;
  const saleId =
    booking.saleId ??
    (booking.balancePayments ?? []).find((payment) => payment.saleId)?.saleId;
  return saleId ? String(saleId) : null;
}

/** The customer's PIN and arrival QR, from confirmed until check-in. */
function customerCheckIn(
  booking: Pick<BookingDocument, "_id" | "status" | "pin" | "checkInToken">,
) {
  if (booking.status !== "confirmed" || !booking.pin || !booking.checkInToken) {
    return null;
  }
  return {
    pin: booking.pin,
    qrUrl: checkInUrl(String(booking._id), booking.checkInToken),
  };
}

export function bookingView(
  booking: BookingDocument,
  shop: BookingShopSummary,
  refundStatus: DepositRefundStatus = "pending",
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
    balancePaid: balancePaid(booking),
    balanceDue: balanceDue(booking),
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
    checkIn: customerCheckIn(booking),
    balanceRequest: booking.balanceRequest
      ? {
          amount: booking.balanceRequest.amount,
          requestedAt: booking.balanceRequest.requestedAt,
          payUrl: balancePayUrl(String(booking._id)),
        }
      : null,
    checkedInAt: booking.checkedInAt ?? null,
    checkInMethod: booking.checkInMethod ?? null,
    extendedMinutes: booking.extendedMinutes ?? 0,
    doneAt: booking.doneAt ?? null,
    feedbackSaleId: feedbackSale(booking),
    noShowAt: booking.noShowAt ?? null,
    remindedDayAt: booking.remindedDayAt ?? null,
    remindedSoonAt: booking.remindedSoonAt ?? null,
    lateNoticeAt: booking.lateNoticeAt ?? null,
    balancePayments: (booking.balancePayments ?? []).map((payment) => ({
      amount: payment.amount,
      method: payment.method,
      paidAt: payment.paidAt,
    })),
    cancelReason: booking.cancelReason ?? null,
    depositKept: booking.depositKept ?? false,
    depositRefund: booking.depositRefund
      ? {
          amount: booking.depositRefund.amount,
          by: booking.depositRefund.by,
          status: refundStatus,
          requestedAt: booking.depositRefund.requestedAt,
        }
      : null,
    timeChange: booking.timeChange
      ? {
          startsAt: booking.timeChange.startsAt,
          endsAt: booking.timeChange.endsAt,
          requestedAt: booking.timeChange.requestedAt,
        }
      : null,
    /** What the customer asked for, on a quote-first service. */
    ask: booking.askNote
      ? { note: booking.askNote, photos: booking.askPhotos ?? [] }
      : null,
    quote: booking.quote
      ? {
          lines: booking.quote.lines.map(({ name, quantity, price }) => ({
            name,
            quantity,
            price,
          })),
          total: booking.quote.total,
          sentAt: booking.quote.sentAt,
          validUntil: booking.quote.validUntil,
        }
      : null,
    createdAt: booking.createdAt,
  };
}

/** What the shop sees: the customer, and what the deposit pays out. */
export function shopBookingView(
  booking: BookingDocument,
  shop: BookingShopSummary,
  extra: {
    bookings?: number;
    noShows?: number;
    clashes?: number | null;
    refundStatus?: DepositRefundStatus;
  } = {},
) {
  const kept =
    [
      "requested",
      "confirmed",
      "suggested",
      "in_progress",
      "done",
      "no_show",
    ].includes(bookingState(booking)) ||
    (booking.status === "cancelled" && Boolean(booking.depositKept));
  const refunded = booking.depositRefund?.amount ?? 0;
  return {
    ...bookingView(booking, shop, extra.refundStatus),
    // The PIN is the customer's to give; the shop never sees it.
    checkIn: null,
    customer: {
      id: String(booking.customerUserId),
      name: booking.customerName ?? null,
      phone: booking.customerPhone,
      /** Other confirmed bookings this customer has made with the shop. */
      bookings: extra.bookings ?? 0,
      /** Other bookings here they didn't show up for. */
      noShows: extra.noShows ?? 0,
    },
    /** Other bookings at the same time, while the shop still has to answer. */
    calendar:
      extra.clashes === undefined || extra.clashes === null
        ? null
        : { clashes: extra.clashes },
    payout:
      (kept && booking.depositPaidAt
        ? Math.max(
            0,
            splitBreakdown(booking.deposit, booking.paystackFee).net - refunded,
          )
        : 0) +
      (booking.balancePayments ?? []).reduce(
        (sum, payment) => sum + (payment.net ?? payment.amount),
        0,
      ),
  };
}

export type ShopBookingView = ReturnType<typeof shopBookingView>;

export type BookingView = ReturnType<typeof bookingView>;
