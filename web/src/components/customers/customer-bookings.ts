import type { BookingStatus, ShopBooking } from '@/services/bookings'

const GREEN = 'text-[#24C166]'
const AMBER = 'text-[#D9741F]'
const RED = 'text-[#E5383B]'
const GREY = 'text-[#6B7280]'

/** The word under each amount on Customers / Details / Bookings. */
export const CUSTOMER_STATUS: Record<BookingStatus, { label: string; className: string }> = {
  held: { label: 'Not paid', className: GREY },
  expired: { label: 'Not paid', className: GREY },
  requested: { label: 'Request', className: AMBER },
  suggested: { label: 'New time sent', className: AMBER },
  confirmed: { label: 'Confirmed', className: GREEN },
  in_progress: { label: 'In progress', className: GREEN },
  done: { label: 'Completed', className: GREY },
  no_show: { label: 'No-show', className: RED },
  cancelled: { label: 'Cancelled', className: RED },
  declined: { label: 'Declined', className: GREY },
  unanswered: { label: 'Expired', className: GREY },
  asked: { label: 'Quote request', className: AMBER },
  quoted: { label: 'Quote sent', className: AMBER },
}

const OPEN: BookingStatus[] = [
  'requested',
  'suggested',
  'asked',
  'quoted',
  'confirmed',
  'in_progress',
]
/** Bookings that went ahead or were due to: what "booked so far" counts. */
const BOOKED: BookingStatus[] = ['confirmed', 'in_progress', 'done', 'no_show']

/** Upcoming (soonest first) and past (newest first), plus the summary counts. */
export function customerBookingGroups(bookings: ShopBooking[]) {
  const upcoming = bookings
    .filter((booking) => OPEN.includes(booking.status))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
  const past = bookings
    .filter((booking) => !OPEN.includes(booking.status))
    .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime())
  const booked = bookings.filter((booking) => BOOKED.includes(booking.status))
  return {
    upcoming,
    past,
    booked: booked.length,
    noShows: bookings.filter((booking) => booking.status === 'no_show').length,
    bookedTotal: booked.reduce((sum, booking) => sum + booking.total, 0),
  }
}
