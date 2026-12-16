'use client'

import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { useQueryClient } from '@tanstack/react-query'
import { CaretDownIcon } from '@phosphor-icons/react'
import { Button, LoaderCircle, showNotificationToast } from '@/components/ui'
import { OrderDetailTopBar } from '@/components/orders/shop/order-detail-top-bar'
import { useSafeBack } from '@/hooks/use-safe-back'
import { cn } from '@/lib/utils'
import {
  ShopBookingsApi,
  shopBookingKey,
  todayIn,
  useCalendarDay,
  type CalendarBooking,
  type CalendarDay,
} from '@/services/bookings'
import { useDrawerStore } from '@/services/drawer'
import { CalendarRow, FreeRow } from './calendar-row'
import {
  EVERYONE,
  STATUS_CHOICES,
  calendarHref,
  countLabel,
  dayTitle,
  forStaff,
  matchesStatus,
  monthChip,
  weekOf,
  withFreeGaps,
  type CalendarView,
} from './calendar-format'

const CHIP =
  'flex h-11 w-auto shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold tracking-[0.8px] uppercase'
const GREY_CHIP = cn(CHIP, 'bg-[#EEF0F2] text-black hover:bg-[#E5E7EB] hover:text-black')
const BLACK_CHIP = cn(CHIP, 'bg-black text-white hover:bg-black/90 hover:text-white')
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** Calendar: one day's bookings, for everyone or one person, by status. */
export function CalendarScreen({ view }: { view: CalendarView }) {
  const back = useSafeBack('/bookings')
  const { data, isPending } = useCalendarDay(view.date)
  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrderDetailTopBar onBack={back} showMore={false} />
        <main className="flex flex-col px-4 pt-2 pb-8">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">Calendar</h1>
          <FilterChips view={view} day={data} />
          <WeekStrip view={view} timeZone={data?.timeZone} />
          {isPending || !data ? (
            <div className="flex justify-center py-10">
              <LoaderCircle innerBg="#F4F6F8" />
            </div>
          ) : (
            <DayList view={view} day={data} />
          )}
        </main>
      </div>
    </div>
  )
}

function FilterChips({ view, day }: { view: CalendarView; day?: CalendarDay }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const person = day?.staff.find((candidate) => candidate.key === view.staff)
  const status = STATUS_CHOICES.find((choice) => choice.value === view.status)
  const caret = <CaretDownIcon weight="bold" className="size-3.5" aria-hidden />
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-5 pb-1">
      <Button
        type="button"
        variant="ghost"
        className={GREY_CHIP}
        onClick={() => openDrawer({ type: 'calendar-pick-date', props: { view } })}
      >
        {monthChip(view.date)}
        {caret}
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={!day}
        className={person ? BLACK_CHIP : GREY_CHIP}
        onClick={() => day && openDrawer({ type: 'calendar-team', props: { view, day } })}
      >
        {person?.name ?? 'Everyone'}
        {caret}
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={!day}
        className={GREY_CHIP}
        onClick={() => day && openDrawer({ type: 'calendar-status', props: { view, day } })}
      >
        {view.status === 'all' ? 'All status' : status?.label}
        {caret}
      </Button>
    </div>
  )
}

function WeekStrip({ view, timeZone }: { view: CalendarView; timeZone?: string }) {
  const router = useRouter()
  const today = todayIn(timeZone)
  return (
    <div className="grid grid-cols-7 border-b border-[#E5E7EB] pt-5 pb-3">
      {weekOf(view.date).map((date, index) => {
        const selected = date === view.date
        const past = date < today
        return (
          <Button
            key={date}
            type="button"
            variant="ghost"
            onClick={() => router.replace(calendarHref({ ...view, date }))}
            className="flex h-auto flex-col items-center gap-2 p-0 hover:bg-transparent"
          >
            <span
              className={cn(
                'text-[12px] leading-4 font-medium',
                selected ? 'font-bold text-black' : 'text-[#9CA3AF]',
              )}
            >
              {WEEKDAY_LETTERS[index]}
            </span>
            <span
              className={cn(
                'text-[18px] leading-6',
                selected
                  ? 'font-bold text-black'
                  : past
                    ? 'font-normal text-[#9CA3AF]'
                    : 'font-normal text-black',
              )}
            >
              {Number(date.slice(8))}
            </span>
            <span className={cn('h-0.5 w-5 rounded-full', selected ? 'bg-black' : 'bg-transparent')} />
          </Button>
        )
      })}
    </div>
  )
}

function DayList({ view, day }: { view: CalendarView; day: CalendarDay }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const client = useQueryClient()
  const [assigning, setAssigning] = useState<string | null>(null)
  const today = todayIn(day.timeZone)
  const onePerson = view.staff !== EVERYONE
  const shown = forStaff(day.bookings, view.staff).filter((booking) =>
    matchesStatus(booking, view.status),
  )
  const lines = onePerson
    ? withFreeGaps(shown)
    : shown.map((booking) => ({ kind: 'booking' as const, booking }))

  // Who's doing this? needs the booking's free people, so load it first.
  const assign = async (booking: CalendarBooking) => {
    setAssigning(booking.id)
    try {
      const full = await client.fetchQuery({
        queryKey: shopBookingKey(booking.id),
        queryFn: () => ShopBookingsApi.get(booking.id),
      })
      openDrawer({ type: 'booking-assign', props: { booking: full } })
    } catch {
      showNotificationToast({ message: 'Couldn’t load this booking', mode: 'error' })
    } finally {
      setAssigning(null)
    }
  }

  return (
    <>
      <div className="flex items-center justify-between pt-6 pb-4">
        <h2 className="text-[20px] leading-7 font-medium text-black">{dayTitle(view.date, today)}</h2>
        <span className="text-[14px] leading-5 font-medium text-[#6B7280]">
          {countLabel(shown.length)}
        </span>
      </div>
      {lines.length > 0 && (
        <div className="divide-y divide-[#F1F1F1] overflow-hidden rounded-2xl border border-[#F4F6F8] bg-white shadow-[0px_4px_12px_0px_#00000008]">
          {lines.map((line) =>
            line.kind === 'free' ? (
              <FreeRow key={`free-${line.from}`} from={line.from} until={line.until} timeZone={day.timeZone} />
            ) : (
              <CalendarRow
                key={line.booking.id}
                booking={line.booking}
                timeZone={day.timeZone}
                showStaff={!onePerson}
                assigning={assigning === line.booking.id}
                onAssign={assign}
              />
            ),
          )}
        </div>
      )}
      <Button
        type="button"
        variant="ghost"
        onClick={() => openDrawer({ type: 'calendar-block-time', props: { date: view.date } })}
        className="mt-4 h-14 w-full rounded-2xl border border-[#F4F6F8] bg-white text-[15px] font-medium text-[#6B7280] shadow-[0px_4px_12px_0px_#00000008] hover:bg-white hover:text-black"
      >
        Block time
      </Button>
    </>
  )
}
