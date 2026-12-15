'use client'

import { useParams } from 'next/navigation'
import { showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { firstName } from '@/components/bookings/shop/booking-copy'
import { useCheckIn } from '@/components/bookings/shop/check-in/use-check-in'
import { PinEntry } from '@/components/orders/shop/handover/pin-entry'
import { useSafeBack } from '@/hooks/use-safe-back'

export default function CheckInPinPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack(`/bookings/${id}`)
  const { booking, start, pending } = useCheckIn(id)
  const withoutPin = () =>
    start({ withoutPin: true }, (error) =>
      showNotificationToast({
        message: bookingErrorMessage(error, 'Couldn’t check them in'),
        mode: 'error',
      }),
    )
  return (
    <PinEntry
      who={booking ? firstName(booking.customer.name) : undefined}
      pending={pending}
      submit={(pin, fail) => start({ pin }, fail)}
      onBack={back}
      scanHref={`/bookings/${id}/check-in`}
      onWithoutPin={withoutPin}
      noun="booking"
    />
  )
}
