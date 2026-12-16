import { addDays, formatSlotTime, type CalendarBooking } from '@/services/bookings'

export type CalendarStatus = 'all' | 'needs' | 'confirmed' | 'in_progress' | 'done' | 'cancelled'
export const EVERYONE = 'everyone'

export interface CalendarView {
  date: string
  staff: string
  status: CalendarStatus
}

/** Status sheet rows, in the frame's order. */
export const STATUS_CHOICES: Array<{ value: CalendarStatus; label: string }> = [
  { value: 'all', label: 'All bookings' },
  { value: 'needs', label: 'Needs someone' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
]

const STATUSES = new Set(STATUS_CHOICES.map((choice) => choice.value))

export const asStatus = (value: string | null): CalendarStatus =>
  value && STATUSES.has(value as CalendarStatus) ? (value as CalendarStatus) : 'all'

/** The calendar's address, so the sheets can change one filter at a time. */
export function calendarHref(view: CalendarView): string {
  const params = new URLSearchParams({ date: view.date })
  if (view.staff !== EVERYONE) params.set('staff', view.staff)
  if (view.status !== 'all') params.set('status', view.status)
  return `/bookings/calendar?${params.toString()}`
}

export function matchesStatus(booking: CalendarBooking, status: CalendarStatus): boolean {
  switch (status) {
    case 'all':
      return true
    case 'needs':
      return booking.needsSomeone
    case 'confirmed':
      return booking.status === 'confirmed' && !booking.needsSomeone
    case 'done':
      return booking.status === 'done' || booking.status === 'no_show'
    default:
      return booking.status === status
  }
}

export const forStaff = (bookings: CalendarBooking[], staff: string) =>
  staff === EVERYONE ? bookings : bookings.filter((booking) => booking.staffKey === staff)

/** The label over each row's service, coloured as drawn. */
export function statusTag(booking: CalendarBooking): { label: string; className: string } {
  if (booking.needsSomeone) return { label: 'Needs someone', className: 'text-[#C78A1B]' }
  switch (booking.status) {
    case 'in_progress':
      return { label: 'In progress', className: 'text-[#24C166]' }
    case 'done':
      return { label: 'Done', className: 'text-[#9CA3AF]' }
    case 'no_show':
      return { label: 'No-show', className: 'text-[#E5383B]' }
    case 'cancelled':
      return { label: 'Cancelled', className: 'text-[#E5383B]' }
    default:
      return { label: 'Confirmed', className: 'text-[#9CA3AF]' }
  }
}

/** The Monday-to-Sunday week a date sits in. */
export function weekOf(date: string): string[] {
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7
  const monday = addDays(date, -weekday)
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

const utc = (date: string) => new Date(`${date}T12:00:00Z`)

/** "Thu 19 Nov", or "Today, Thu 19 Nov". */
export function dayTitle(date: string, today: string): string {
  const label = utc(date).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  return date === today ? `Today, ${label}` : label
}

/** "NOV 2026" on the month chip. */
export const monthChip = (date: string) =>
  utc(date)
    .toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' })
    .toUpperCase()

export const countLabel = (count: number) => `${count} booking${count === 1 ? '' : 's'}`

/** "1 today" under each Status row, or for the date picked. */
export function statusCount(status: CalendarStatus, count: number, isToday: boolean): string {
  if (count > 0) return isToday ? `${count} today` : countLabel(count)
  if (!isToday) return 'None'
  return status === 'done' ? 'None yet today' : 'None today'
}

/** "2 bookings · busy till 2:00 PM": each person on the Team sheet. */
export function teamLine(
  bookings: CalendarBooking[],
  isToday: boolean,
  timeZone: string,
  now = new Date(),
): string {
  const count = countLabel(bookings.length)
  if (!isToday || bookings.length === 0) return count
  const at = (iso: string) => formatSlotTime(iso, timeZone)
  const current = bookings.find(
    (booking) => new Date(booking.startsAt) <= now && new Date(booking.endsAt) > now,
  )
  if (current) return `${count} · busy till ${at(current.endsAt)}`
  const next = bookings.find((booking) => new Date(booking.startsAt) > now)
  if (next) return `${count} · free till ${at(next.startsAt)}`
  const last = bookings.at(-1)
  return last ? `${count} · free from ${at(last.endsAt)}` : count
}

export type CalendarLine =
  | { kind: 'booking'; booking: CalendarBooking }
  | { kind: 'free'; from: string; until: string }

/** Shortest gap worth a "Free until" row on one person's day. */
const FREE_GAP_MS = 30 * 60_000

/** One person's day: their bookings, with "Free until" rows between them. */
export function withFreeGaps(bookings: CalendarBooking[]): CalendarLine[] {
  return bookings.flatMap((booking, index): CalendarLine[] => {
    const previous = bookings[index - 1]
    const gap =
      previous &&
      new Date(booking.startsAt).getTime() - new Date(previous.endsAt).getTime() >= FREE_GAP_MS
    return gap
      ? [
          { kind: 'free', from: previous.endsAt, until: booking.startsAt },
          { kind: 'booking', booking },
        ]
      : [{ kind: 'booking', booking }]
  })
}
