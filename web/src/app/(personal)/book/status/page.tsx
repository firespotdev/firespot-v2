'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { LoaderCircle } from '@/components/ui'
import { RequestSentScreen } from '@/components/bookings/customer'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import {
  useBooking,
  useBookingSelectionStore,
  type Booking,
} from '@/services/bookings'

const STILL_WAITING_MS = 30_000

function Waiting({ text }: { text: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#F4F6F8] font-satoshi">
      <div className="size-10">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
      <p className="text-[15px] font-medium text-[#6B7280]">{text}</p>
    </div>
  )
}

const isSent = (booking?: Booking) =>
  booking?.status === 'requested' || booking?.status === 'confirmed'

/** True once a deposit has stayed unconfirmed for a while. */
function useStillWaiting(pending: boolean) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setLate(true), STILL_WAITING_MS)
    return () => clearTimeout(timer)
  }, [pending])
  return pending && late
}

/** The booked services leave the selection once the request is sent. */
function useClearSelection(booking?: Booking) {
  const cleared = useRef(false)
  useEffect(() => {
    if (!isSent(booking) || !booking || cleared.current) return
    cleared.current = true
    useBookingSelectionStore.getState().clear(booking.merchant.id)
  }, [booking])
}

function BookingStatus() {
  const id = useSearchParams().get('id') ?? undefined
  const router = useRouter()
  const { data: booking, isError } = useBooking(id, true)
  useClearSelection(booking)
  const pending = booking?.status === 'held' && !booking.failureReason
  const stillWaiting = useStillWaiting(pending)

  if (!id || isError) return <Waiting text="We couldn’t find this booking." />
  if (!booking) return <Waiting text="Confirming your deposit…" />

  const payAgain = () => router.replace(`/book/${encodeURIComponent(booking.id)}`)

  if (isSent(booking)) {
    return (
      <RequestSentScreen
        booking={booking}
        onDone={() => router.push('/activity')}
        onView={() =>
          router.push(`/activity/bookings/${encodeURIComponent(booking.id)}`)
        }
      />
    )
  }
  if (booking.failureReason || booking.status === 'expired') {
    return (
      <PaymentFailedScreen
        reason={
          booking.status === 'expired'
            ? 'Your time was released before the deposit came through. Nothing was taken.'
            : `${booking.failureReason} Your time is held for 10 more minutes.`
        }
        onOkay={payAgain}
        onUseAnotherMethod={payAgain}
      />
    )
  }
  if (stillWaiting) {
    return (
      <PaymentOutcomeScreen
        emoji="⏳"
        emojiLabel="Hourglass"
        title="We haven’t received your deposit yet"
        message="If you paid, your booking will appear as soon as it’s confirmed. Otherwise, try paying again."
        actionLabel="Pay again"
        onAction={payAgain}
        onOkay={payAgain}
      />
    )
  }
  return <Waiting text={pending ? 'Confirming your deposit…' : ''} />
}

/** Where Paystack returns to after a booking deposit. */
export default function BookingStatusPage() {
  return (
    <Suspense fallback={<Waiting text="Confirming your deposit…" />}>
      <BookingStatus />
    </Suspense>
  )
}
