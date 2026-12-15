import { format } from 'date-fns'
import { channelLabel, nairaShort } from '@/components/orders/shop/order-format'
import { formatSlotTime, type Booking } from '@/services/bookings'

const LAGOS = 'Africa/Lagos'

/** "₦10,000", as booking screens draw money. */
export const money = nairaShort

/** The booking's day in the shop's time zone, YYYY-MM-DD. */
export const bookingDay = (at: string, timeZone = LAGOS) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at))

/** "Thu 19 Nov". */
export const shortDay = (at: string, timeZone = LAGOS) =>
  new Date(at).toLocaleDateString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

/** "today", "tomorrow" or "Thu 19 Nov". */
export function relativeDay(at: string, now = new Date()): string {
  const day = bookingDay(at)
  if (day === bookingDay(now.toISOString())) return 'today'
  if (day === bookingDay(new Date(now.getTime() + 86_400_000).toISOString())) {
    return 'tomorrow'
  }
  return shortDay(at)
}

/** "Thu 19 Nov at 10:00 AM", or "today at 10:00 AM". */
export const dayAt = (at: string, now = new Date()) =>
  `${relativeDay(at, now)} at ${formatSlotTime(at)}`

/** "Thu 19 Nov · 10:00 AM — 3:00 PM". */
export const timeRange = (booking: Pick<Booking, 'startsAt' | 'endsAt'>) =>
  `${shortDay(booking.startsAt)} · ${formatSlotTime(booking.startsAt)} — ${formatSlotTime(booking.endsAt)}`

/** "Nov 16, 2026 . 10:29 AM", as the timeline stamps steps. */
export const stamp = (at?: string | null) =>
  at ? format(new Date(at), 'MMM d, yyyy . h:mm a') : ''

/** "2:29 PM today" or "2:29 PM Thu 19 Nov", for a deadline. */
export function deadlineLabel(at?: string | null, now = new Date()): string {
  if (!at) return 'soon'
  const day = relativeDay(at, now)
  return `${formatSlotTime(at)} ${day}`
}

/** "Deposit (25%)" when the deposit is a clean share of the total. */
export function depositLabel(booking: Pick<Booking, 'deposit' | 'total'>): string {
  if (booking.total <= 0 || booking.deposit <= 0) return 'Deposit'
  const percent = (booking.deposit / booking.total) * 100
  return Number.isInteger(percent) ? `Deposit (${percent}%)` : 'Deposit'
}

/** "2 services · 5 hrs" style count. */
export const serviceCount = (count: number) =>
  `${count} service${count === 1 ? '' : 's'}`

/** States where nothing more happens and the deposit went back. */
export const isClosed = (booking: Pick<Booking, 'status'>) =>
  booking.status === 'declined' ||
  booking.status === 'unanswered' ||
  booking.status === 'cancelled'

/** The shop kept the deposit: a late cancel or a no-show, not given back. */
export const depositKept = (
  booking: Pick<Booking, 'status' | 'depositKept' | 'depositRefund'>,
) =>
  !booking.depositRefund &&
  (booking.status === 'no_show' ||
    (booking.status === 'cancelled' && booking.depositKept))

export type RefundState = 'pending' | 'processed' | 'failed'

/** The deposit going back to the customer, and where it stands; null if none. */
export function depositBack(
  booking: Pick<
    Booking,
    'status' | 'deposit' | 'depositPaidAt' | 'depositKept' | 'depositRefund' | 'refund'
  >,
): { amount: number; status: RefundState; at?: string } | null {
  if (!booking.depositPaidAt || booking.deposit <= 0) return null
  if (booking.depositRefund) {
    return {
      amount: booking.depositRefund.amount,
      status: booking.depositRefund.status,
      at: booking.depositRefund.requestedAt,
    }
  }
  if (!isClosed(booking) || depositKept(booking)) return null
  const status = booking.refund?.status
  return {
    amount: booking.deposit,
    status: status === 'processed' ? 'processed' : status === 'failed' ? 'failed' : 'pending',
  }
}

/** "card", "bank transfer": how the deposit was paid, after a dot. */
export const paidBy = (channel?: string | null) =>
  channelLabel(channel ?? undefined).toLowerCase()
