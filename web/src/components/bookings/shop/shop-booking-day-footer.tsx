'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { useShopBookingDay, type ShopBooking } from '@/services/bookings'
import { isBookingDay, minutesLate } from '../booking-day-format'

const PILL = 'h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold'
const GREY = cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED] hover:text-black')
const BLACK = cn(PILL, 'bg-black text-white hover:bg-black/90 hover:text-white')

/** The customer was messaged at 10 minutes late, so the shop is asked then. */
const ASK_AFTER_MIN = 10
const WAIT_MS = 10 * 60_000

const failed = (fallback: string) => (error: unknown) =>
  showNotificationToast({ message: bookingErrorMessage(error, fallback), mode: 'error' })

/** A clock that ticks each minute, so "late" turns on by itself. */
function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Confirmed on the day: check in, or once they're late, wait or mark a no-show. */
function ConfirmedButtons({ booking }: { booking: ShopBooking }) {
  const now = useMinute()
  const { noShow } = useShopBookingDay()
  const [asked, setAsked] = useState(false)
  const [waitUntil, setWaitUntil] = useState(0)
  const late = minutesLate(booking, now) >= ASK_AFTER_MIN
  const askingNoShow = (asked || late) && now.getTime() >= waitUntil

  if (askingNoShow) {
    return (
      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setAsked(false)
            setWaitUntil(Date.now() + WAIT_MS)
          }}
          className={GREY}
        >
          Wait 10 more min
        </Button>
        <Button
          type="button"
          disabled={noShow.isPending}
          onClick={() =>
            noShow.mutate(booking.id, { onError: failed('Couldn’t mark a no-show') })
          }
          className={BLACK}
        >
          {noShow.isPending ? <Spinner /> : 'Mark no-show'}
        </Button>
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      <Button type="button" variant="ghost" onClick={() => setAsked(true)} className={GREY}>
        They didn’t come
      </Button>
      <Link
        href={`/bookings/${booking.id}/check-in`}
        className={cn(BLACK, 'flex items-center justify-center')}
      >
        Check in
      </Link>
    </div>
  )
}

/** In progress: run over by 30 minutes, or collect the balance. */
function InProgressButtons({ booking }: { booking: ShopBooking }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { extend } = useShopBookingDay()
  const due = booking.balanceDue
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        disabled={extend.isPending}
        onClick={() =>
          extend.mutate(booking.id, {
            onSuccess: () => showNotificationToast({ message: 'Added 30 minutes' }),
            onError: failed('Couldn’t add 30 minutes'),
          })
        }
        className={GREY}
      >
        {extend.isPending ? <Spinner /> : '+30 min'}
      </Button>
      {due > 0 && (
        <Button
          type="button"
          onClick={() => openDrawer({ type: 'booking-collect', props: { booking } })}
          className={BLACK}
        >
          Collect {due.toLocaleString('en-NG')}
        </Button>
      )}
    </div>
  )
}

/** The footer buttons for the day itself, or null when none apply. */
export function dayButtons(booking: ShopBooking) {
  if (booking.status === 'in_progress') return <InProgressButtons booking={booking} />
  if (booking.status === 'confirmed' && isBookingDay(booking)) {
    return <ConfirmedButtons booking={booking} />
  }
  return null
}
