'use client'

import { useParams } from 'next/navigation'
import { BackButton, Button, LoaderCircle, TagFooter } from '@/components/ui'
import {
  BookingAppointmentSection,
  BookingMoneySection,
  BookingStatusCard,
  BookingStepper,
  BookingTimelineSection,
} from '@/components/bookings/customer'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useBooking } from '@/services/bookings'

/** A customer's booking: where it stands, the money, when and who. */
export default function MyBookingPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack('/activity')
  const { data: booking, isPending, isError, refetch } = useBooking(id)

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <header className="sticky top-0 z-40 flex h-13 items-center px-4">
          <BackButton onClick={back} />
        </header>
        {isError || !booking ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <h1 className="text-[20px] font-bold text-black">
              Couldn’t open this booking
            </h1>
            <p className="mt-1 text-sm font-medium text-[#00000080]">
              It may belong to another account, or your connection dropped.
            </p>
            <Button
              type="button"
              onClick={() => void refetch()}
              className="mt-6 h-11 w-auto px-6"
            >
              Try again
            </Button>
          </div>
        ) : (
          <main className="flex flex-col gap-6 px-4 pt-2">
            <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
              Booking #{booking.number ?? '—'}
            </h1>
            <BookingStepper booking={booking} />
            <BookingStatusCard booking={booking} />
            <BookingMoneySection booking={booking} />
            <BookingAppointmentSection booking={booking} />
            <BookingTimelineSection booking={booking} />
          </main>
        )}
        <TagFooter className="pt-6 pb-8" />
      </div>
    </div>
  )
}
