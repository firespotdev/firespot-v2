'use client'

import { useEffect, useRef } from 'react'
import { useParams } from 'next/navigation'
import { LoaderCircle, TagFooter } from '@/components/ui'
import { BookingStepper } from '@/components/bookings/booking-stepper'
import {
  BookingAppointmentSection,
  BookingFooter,
  BookingMoneySection,
  BookingPinSection,
  BookingRefundSection,
  BookingShopSection,
  BookingStatusCard,
  BookingTimelineSection,
} from '@/components/bookings/customer'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { OrderDetailTopBar } from '@/components/orders/shop/order-detail-top-bar'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useDrawerStore } from '@/services/drawer'
import { useBooking } from '@/services/bookings'

const PAGE = 'min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi'

/** A customer's booking: where it stands, the money, the shop, when and who. */
export default function MyBookingPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack('/activity')
  const { data: booking, isPending, isError, refetch } = useBooking(id)
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const shownTime = useRef<string | null>(null)

  // A new time from the shop waits for an answer: show it once per suggestion.
  const suggestion = booking?.status === 'suggested' ? booking.suggestedAt : null
  useEffect(() => {
    if (!booking || !suggestion || shownTime.current === suggestion) return
    shownTime.current = suggestion
    openDrawer({ type: 'booking-answer-time', props: { booking } })
  }, [booking, suggestion, openDrawer])

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  if (isError || !booking) {
    return (
      <div className={PAGE}>
        <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
          <OrderDetailTopBar onBack={back} showMore={false} />
          <OrderLoadError
            emoji="📅"
            title="Couldn’t open this booking"
            details="It may belong to another account, or your connection dropped."
            onRetry={() => void refetch()}
          />
        </div>
      </div>
    )
  }

  return (
    <div className={PAGE}>
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrderDetailTopBar
          onBack={back}
          onMore={() => openDrawer({ type: 'booking-my-options', props: { booking } })}
        />
        <main className="flex flex-col gap-6 px-4 pt-4">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            {booking.status === 'asked' || booking.status === 'quoted'
              ? 'Request'
              : 'Booking'}{' '}
            #{booking.number ?? '—'}
          </h1>
          <BookingStepper
            status={booking.status}
            quote={Boolean(booking.ask)}
            // Booking details / Cancelled by the shop draws it at Request.
            step={booking.status === 'cancelled' && booking.closedBy === 'shop' ? 0 : undefined}
          />
          <BookingStatusCard booking={booking} />
          <BookingRefundSection booking={booking} />
          <BookingPinSection booking={booking} />
          <BookingMoneySection booking={booking} />
          <BookingShopSection booking={booking} />
          <BookingAppointmentSection booking={booking} />
          <BookingTimelineSection booking={booking} />
        </main>
        <TagFooter className="pt-6 pb-8" />
        <BookingFooter booking={booking} />
      </div>
    </div>
  )
}
