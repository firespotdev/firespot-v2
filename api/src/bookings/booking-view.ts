import type { BookingDocument, BookingState } from "../schemas/booking.schema";

/** How long the shop has to answer a request. */
export const RESPOND_WITHIN_MS = 4 * 60 * 60_000;
/** How long a slot is held while the customer pays. */
export const HOLD_MS = 10 * 60_000;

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
    createdAt: booking.createdAt,
  };
}

export type BookingView = ReturnType<typeof bookingView>;
