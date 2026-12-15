import { formatSlotTime, type Booking } from '@/services/bookings'
import { bookingDay, shortDay } from './booking-format'

/** "QR scanned", as the check-in card and timeline say how they arrived. */
export const CHECK_IN_HOW: Record<NonNullable<Booking['checkInMethod']>, string> = {
  qr: 'QR scanned',
  pin: 'PIN entered',
  no_pin: 'Checked in without a PIN',
}

/** "yesterday", "today" or "Mon 16 Nov", for when something was sent. */
function sentDay(at: string, now: Date): string {
  const day = bookingDay(at)
  if (day === bookingDay(now.toISOString())) return 'today'
  if (day === bookingDay(new Date(now.getTime() - 86_400_000).toISOString())) {
    return 'yesterday'
  }
  return shortDay(at)
}

/** "Sent yesterday and at 8:00 AM", or null before any reminder went. */
export function remindersSent(
  booking: Pick<Booking, 'remindedDayAt' | 'remindedSoonAt'>,
  now = new Date(),
): string | null {
  const parts = [
    booking.remindedDayAt ? sentDay(booking.remindedDayAt, now) : null,
    booking.remindedSoonAt ? `at ${formatSlotTime(booking.remindedSoonAt)}` : null,
  ].filter(Boolean)
  return parts.length ? `Sent ${parts.join(' and ')}` : null
}

/** "Arrived 9:58 AM · QR scanned". */
export const arrivedLine = (booking: Pick<Booking, 'checkedInAt' | 'checkInMethod'>) =>
  booking.checkedInAt
    ? `Arrived ${formatSlotTime(booking.checkedInAt)}${booking.checkInMethod ? ` · ${CHECK_IN_HOW[booking.checkInMethod]}` : ''}`
    : ''

/** Minutes past the start time, for "20 min late". */
export const minutesLate = (booking: Pick<Booking, 'startsAt'>, now = new Date()) =>
  Math.floor((now.getTime() - new Date(booking.startsAt).getTime()) / 60_000)

/** The booking is today or already under way, so check-in applies. */
export const isBookingDay = (booking: Pick<Booking, 'startsAt'>, now = new Date()) =>
  bookingDay(booking.startsAt) <= bookingDay(now.toISOString())
