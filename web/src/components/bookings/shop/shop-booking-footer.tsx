'use client'

import Link from 'next/link'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { useAcceptBooking, type ShopBooking } from '@/services/bookings'
import { firstName } from './booking-copy'
import { dayButtons } from './shop-booking-day-footer'

const PILL = 'h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold'

/** Decline, New time and Accept, for a request waiting on the shop. */
export function BookingAnswerButtons({ booking }: { booking: ShopBooking }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const accept = useAcceptBooking()
  const busy = accept.isPending

  const runAccept = () =>
    accept.mutate(booking.id, {
      onSuccess: () =>
        showNotificationToast({ message: 'Booking accepted', mode: 'success' }),
      onError: (error) =>
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t accept this booking'),
          mode: 'error',
        }),
    })

  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => openDrawer({ type: 'booking-decline', props: { booking } })}
        className={cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')}
      >
        Decline
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() =>
          openDrawer({ type: 'booking-suggest-time', props: { booking } })
        }
        className={cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')}
      >
        New time
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={runAccept}
        className={cn(PILL, 'bg-[#24C166] text-white hover:bg-[#24C166]/90')}
      >
        {busy ? <Spinner /> : 'Accept'}
      </Button>
    </div>
  )
}

const BAR =
  'sticky bottom-0 mt-auto bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]'

/** The white bar at the bottom: the answers to a request, or a message once closed. */
export function ShopBookingFooter({ booking }: { booking: ShopBooking }) {
  const day = dayButtons(booking)
  if (day) return <div className={BAR}>{day}</div>
  if (booking.status === 'requested') {
    return (
      <div className={BAR}>
        <BookingAnswerButtons booking={booking} />
      </div>
    )
  }
  if (booking.status !== 'declined' && booking.status !== 'unanswered') return null
  return (
    <div className={BAR}>
      <Link
        href="/messages"
        className="flex h-10 w-full items-center justify-center rounded-[40px] bg-black text-[14px] leading-5 font-bold text-white hover:bg-black/90"
      >
        Message {firstName(booking.customer.name)}
      </Link>
    </div>
  )
}
