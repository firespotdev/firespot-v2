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
import { isBookingDay, minutesLate, remindersSent } from '../booking-day-format'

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
/** "Bridal hair for 3." from what the customer typed. */
const sentence = (text: string) => {
  const trimmed = text.trim().replace(/[.!?]+$/, '')
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1)
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Quotes / Request, and what follows, for a quote-first request. */
function quoteCopy(
  booking: ShopBooking,
  who: string,
  now: Date,
): { chip: string; body: string } | null {
  switch (booking.status) {
    case 'asked': {
      const due = booking.respondBy
      return {
        chip: due
          ? `Quote due ${relativeDay(due, now)} ${formatSlotTime(due)}`
          : 'Quote due',
        body: `${who} wants a price before booking: ${sentence(booking.ask?.note ?? '')}. ${capital(dayAt(booking.startsAt, now))}. ${who} pays the deposit when they accept your quote.`,
      }
    }
    case 'quoted':
      return {
        chip: `Waiting for ${who}`,
        body: `You quoted ${money(booking.quote?.total ?? booking.total)}. ${who} has until ${deadlineLabel(booking.answerBy, now)} to pay the ${money(booking.deposit)} deposit. The booking is confirmed when they do.`,
      }
    case 'declined':
      return { chip: 'Declined', body: 'You declined this quote request.' }
    case 'unanswered':
      return booking.closedBy === 'customer'
        ? {
            chip: 'Expired',
            body: `${who} didn’t pay the deposit in time, so the quote closed.`,
          }
        : {
            chip: 'Expired',
            body: 'You didn’t send a price in time, so the request expired.',
          }
    default:
      return null
  }
}

export function shopStatusCopy(
  booking: ShopBooking,
  now = new Date(),
): { chip: string; body: string } {
  const who = firstName(booking.customer.name)
  const what = serviceCount(booking.services.length)
  const deposit = money(booking.deposit)
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  if (booking.ask && !paid) {
    const quote = quoteCopy(booking, who, now)
    if (quote) return quote
  }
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
      return booking.timeChange
        ? timeChangeCopy(booking, who, now)
        : confirmedCopy(booking, who, now)
    case 'cancelled':
      return cancelledCopy(booking, who)
    case 'in_progress':
      return inProgressCopy(booking, who)
    case 'done':
      return {
        chip: booking.balanceDue === 0 ? 'Done · paid in full' : 'Done',
        body: `Finished at ${formatSlotTime(booking.doneAt ?? booking.endsAt)}.${booking.balancePaid > 0 ? ` ${who} paid the ${money(booking.balancePaid)} balance.` : ''} Saved to your Sales and their receipts. We’ll ask them for a review tomorrow.`,
      }
    case 'no_show':
      // No Figma frame after the shop marks a no-show, unless it refunds.
      return booking.depositRefund
        ? refundedCopy(booking, who)
        : { chip: 'No-show', body: '' }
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

/** Booking details / Reschedule request: the customer asked inside the window. */
function timeChangeCopy(
  booking: ShopBooking,
  who: string,
  now: Date,
): { chip: string; body: string } {
  const asked = booking.timeChange?.startsAt ?? booking.startsAt
  const what = booking.services.length === 2 ? 'both services' : booking.services.length > 2 ? 'all services' : 'the booking'
  const hours = booking.merchant.freeCancelHours
  const close = hours ? `It is less than ${hours} hours before, so you decide.` : 'You decide.'
  const deposit = booking.depositPaidAt && booking.deposit > 0 ? ' Their deposit moves with the booking.' : ''
  return {
    chip: 'Reschedule requested',
    body: `${who} asked to move ${what} to ${dayAt(asked, now)}. ${close}${deposit}`,
  }
}

/** You refunded the deposit: it goes back the way they paid. */
function refundedCopy(booking: ShopBooking, who: string): { chip: string; body: string } {
  const refund = booking.depositRefund
  const amount = refund?.amount ?? booking.deposit
  const what =
    amount < booking.deposit
      ? `${money(amount)} of ${who}’s ${money(booking.deposit)} deposit`
      : `${who}’s ${money(amount)} deposit`
  return {
    chip: 'Refunded',
    body: `You refunded ${what} at ${formatSlotTime(refund?.requestedAt ?? booking.startsAt)}. It goes back the way they paid and comes out of your next payout.`,
  }
}

/** Booking details / Cancelled late, or Refunded after it. */
function cancelledCopy(booking: ShopBooking, who: string): { chip: string; body: string } {
  if (booking.depositRefund?.by === 'shop') return refundedCopy(booking, who)
  if (booking.closedBy === 'customer' && booking.depositKept) {
    const hours = booking.merchant.freeCancelHours
    const late = hours ? `, less than ${hours} hours before` : ''
    return {
      chip: 'Cancelled',
      body: `${who} cancelled at ${formatSlotTime(booking.closedAt ?? booking.startsAt)}${late}. You keep their ${money(booking.deposit)} deposit under your policy. Your ${formatSlotTime(booking.startsAt)} — ${formatSlotTime(booking.endsAt)} slot is open again.`,
    }
  }
  // No Figma frame for a free cancel or the shop's own cancel yet.
  return { chip: 'Cancelled', body: '' }
}

/** Confirmed: the day ahead, or how late the customer is. */
function confirmedCopy(
  booking: ShopBooking,
  who: string,
  now: Date,
): { chip: string; body: string } {
  const what = serviceCount(booking.services.length)
  const late = minutesLate(booking, now)
  if (late > 0) {
    const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
    const messaged = booking.lateNoticeAt
      ? ` We messaged them at ${formatSlotTime(booking.lateNoticeAt)}.`
      : ''
    const kept = paid
      ? ` Under your policy you keep the ${money(booking.deposit)} deposit after 30 minutes. They agreed to this when they paid.`
      : ''
    return {
      chip: `${late} min late`,
      body: `${who} was due at ${formatSlotTime(booking.startsAt)} and hasn’t checked in.${messaged}${kept}`,
    }
  }
  const sent = remindersSent(booking, now)
  const reminders = sent
    ? `They got reminders ${sent.replace(/^Sent /, '')}.`
    : `${who} gets reminders the day before and 2 hours before.`
  const scan = isBookingDay(booking, now) ? ' Scan their QR when they arrive.' : ''
  return {
    chip: `Confirmed · ${relativeDay(booking.startsAt, now)}, ${formatSlotTime(booking.startsAt)}`,
    body: `${who} is booked for ${dayAt(booking.startsAt, now)} for ${what}. ${reminders}${scan}`,
  }
}

/** In progress: when it started, what follows, and what's owed at the end. */
function inProgressCopy(booking: ShopBooking, who: string): { chip: string; body: string } {
  const [first, second] = booking.services
  const secondAt = second
    ? new Date(new Date(booking.startsAt).getTime() + first.durationMinutes * 60_000).toISOString()
    : null
  const follows = second && secondAt ? ` ${second.name} follows at ${formatSlotTime(secondAt)}.` : ''
  const owes =
    booking.balanceDue > 0
      ? ` ${who} owes ${money(booking.balanceDue)} when you finish.`
      : ' Nothing left to collect.'
  return {
    chip: `In progress · ends about ${formatSlotTime(booking.endsAt)}`,
    body: `Started at ${formatSlotTime(booking.checkedInAt ?? booking.startsAt)} with ${first?.name ?? what(booking)}.${follows}${owes}`,
  }
}

const what = (booking: ShopBooking) => serviceCount(booking.services.length)

/** Where the refunded deposit is, as the refund card says it. */
export function refundLine(status: 'pending' | 'processed' | 'failed'): string {
  switch (status) {
    case 'processed':
      return 'Sent to their bank'
    case 'failed':
      return 'Retrying the refund'
    default:
      return 'Back to their bank automatically'
  }
}
