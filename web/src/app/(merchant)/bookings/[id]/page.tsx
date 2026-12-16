'use client'

import { useParams } from 'next/navigation'
import { LoaderCircle, TagFooter } from '@/components/ui'
import { BookingStepper } from '@/components/bookings/booking-stepper'
import {
  ShopBookingAppointmentSection,
  ShopBookingCalendarSection,
  ShopBookingCheckInSection,
  ShopBookingCustomerSection,
  ShopBookingFooter,
  ShopBookingMoneySection,
  ShopBookingPhotosSection,
  ShopBookingRefundSection,
  ShopBookingStatusCard,
  ShopBookingTimeChangeSection,
  ShopBookingTimelineSection,
} from '@/components/bookings/shop'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { OrderDetailTopBar } from '@/components/orders/shop/order-detail-top-bar'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useShopBooking } from '@/services/bookings'
import { useDrawerStore } from '@/services/drawer'

const PAGE = 'min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi'

/** One booking from the shop's side: the request, the money, who and when. */
export default function ShopBookingPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack('/bookings')
  const { data: booking, isPending, isError, refetch } = useShopBooking(id)
  const openDrawer = useDrawerStore((state) => state.openDrawer)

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
            details="It may belong to another shop, or your connection dropped."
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
          onMore={() => openDrawer({ type: 'booking-options', props: { booking } })}
        />
        <main className="flex flex-col gap-6 px-4 pt-4">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            {booking.status === 'asked' || booking.status === 'quoted'
              ? 'Request'
              : 'Booking'}{' '}
            #{booking.number}
          </h1>
          <BookingStepper status={booking.status} quote={Boolean(booking.ask)} />
          <ShopBookingStatusCard booking={booking} />
          <ShopBookingCalendarSection booking={booking} />
          <ShopBookingTimeChangeSection booking={booking} />
          <ShopBookingCheckInSection booking={booking} />
          <ShopBookingRefundSection booking={booking} />
          <ShopBookingPhotosSection booking={booking} />
          <ShopBookingMoneySection booking={booking} />
          <ShopBookingCustomerSection booking={booking} />
          <ShopBookingAppointmentSection booking={booking} />
          <ShopBookingTimelineSection booking={booking} />
        </main>
        <TagFooter className="pt-6 pb-8" />
        <ShopBookingFooter booking={booking} />
      </div>
    </div>
  )
}
