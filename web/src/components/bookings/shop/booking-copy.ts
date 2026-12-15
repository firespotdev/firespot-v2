import { timeLeft } from '@/components/orders/shop/order-format'
import {
  formatSlotTime,
  type DeclineReason,
  type ShopBooking,
} from '@/services/bookings'
import {
  bookingDay,
  dayAt,
  deadlineLabel,
  money,
  relativeDay,
  serviceCount,
} from '../booking-format'

export { bookingDay }

/** The reasons a shop can give, in Figma's order. Home service comes later. */
export const DECLINE_REASONS: Array<{ value: DeclineReason; label: string }> = [
  { value: 'fully_booked', label: 'Fully booked that day' },
  { value: 'staff_unavailable', label: 'Stylist not available' },
  { value: 'unclear', label: 'Request is unclear' },
  { value: 'other', label: 'Other' },
]

/** "because they’re fully booked that day", for the customer's note. */
export const DECLINE_BECAUSE: Record<DeclineReason, string> = {
  fully_booked: 'because they’re fully booked that day',
  staff_unavailable: 'because the stylist isn’t available',
  unclear: 'because the request was unclear',
  other: '',
}

export const firstName = (name?: string | null) =>
  name?.trim().split(/\s+/)[0] || 'The customer'

/** "Knotless braids" or "2 services", as list cards name what was booked. */
export const servicesLabel = (booking: Pick<ShopBooking, 'services'>) =>
  booking.services.length === 1
    ? booking.services[0].name
    : serviceCount(booking.services.length)

export const totalMinutes = (booking: Pick<ShopBooking, 'services'>) =>
  booking.services.reduce((sum, service) => sum + service.durationMinutes, 0)

const FOUR_HOURS_MS = 4 * 60 * 60_000

/** "within 4 hours" when the shop had the full window, else "in time". */
function withinLabel(booking: ShopBooking): string {
  if (!booking.respondBy || !booking.depositPaidAt) return 'in time'
  const window =
    new Date(booking.respondBy).getTime() - new Date(booking.depositPaidAt).getTime()
  return Math.abs(window - FOUR_HOURS_MS) < 60_000 ? 'within 4 hours' : 'in time'
}

/** The chip and note for the shop, worded as the Figma booking details. */
export function shopStatusCopy(
  booking: ShopBooking,
  now = new Date(),
): { chip: string; body: string } {
  const who = firstName(booking.customer.name)
  const what = serviceCount(booking.services.length)
  const deposit = money(booking.deposit)
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  switch (booking.status) {
    case 'requested': {
      const left = timeLeft(booking.respondBy, now)
      return {
        chip: left ? `Respond in ${left}` : 'Respond now',
        body: `${who} booked ${what} for ${dayAt(booking.startsAt, now)}${paid ? ` and paid a ${deposit} deposit` : ''}. Accept, or suggest another time. If you don’t respond by ${deadlineLabel(booking.respondBy, now)}, the request expires${paid ? ` and ${who} gets the deposit back automatically` : ''}.`,
      }
    }
    case 'suggested':
      return {
        chip: `Waiting for ${who}`,
        body: `You suggested ${dayAt(booking.startsAt, now)} instead of ${booking.requestedStartsAt ? dayAt(booking.requestedStartsAt, now) : 'the time asked for'}. ${who} has until ${deadlineLabel(booking.answerBy, now)} to answer. If ${who} turns it down or doesn’t answer, the deposit goes back.`,
      }
    case 'confirmed':
      return {
        chip: `Confirmed · ${relativeDay(booking.startsAt, now)}, ${formatSlotTime(booking.startsAt)}`,
        body: `${who} is booked for ${dayAt(booking.startsAt, now)} for ${what}. ${who} gets reminders the day before and 2 hours before.`,
      }
    case 'declined':
      return booking.closedBy === 'customer'
        ? {
            chip: 'Declined',
            body: `${who} turned down the new time you suggested.${paid ? ` The ${deposit} deposit goes back the way ${who} paid.` : ''}`,
          }
        : {
            chip: 'Declined',
            body: `You declined this request${booking.declineReason ? ` (${DECLINE_REASONS.find((r) => r.value === booking.declineReason)?.label.toLowerCase()})` : ''}.${paid ? ` ${who} gets the ${deposit} deposit back in full.` : ''}`,
          }
    case 'unanswered':
      return booking.closedBy === 'customer'
        ? {
            chip: 'Expired',
            body: `${who} didn’t answer the new time you suggested${paid ? `, so ${who} got the ${deposit} deposit back automatically` : ''}.`,
          }
        : {
            chip: 'Expired',
            body: `This request expired at ${formatSlotTime(booking.respondBy ?? booking.closedAt ?? booking.startsAt)}. It wasn’t answered ${withinLabel(booking)}${paid ? `, so ${who} got the ${deposit} deposit back automatically` : ''}.`,
          }
    default:
      return { chip: booking.status, body: '' }
  }
}

/** Where the refunded deposit is, as the refund card says it. */
export function refundLine(booking: Pick<ShopBooking, 'refund'>): string {
  switch (booking.refund?.status) {
    case 'processed':
      return 'Sent to their bank'
    case 'failed':
      return 'Retrying the refund'
    default:
      return 'Back to their bank automatically'
  }
}
