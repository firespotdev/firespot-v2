'use client'

import { useCallback, useEffect, useRef } from 'react'
import { useRouter } from '@bprogress/next/app'
import { LoaderCircle, showNotificationToast } from '@/components/ui'
import { HandOverCamera, type CameraCopy } from '@/components/orders/shop/handover/hand-over-scanner'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { useSafeBack } from '@/hooks/use-safe-back'
import { firstName } from '../booking-copy'
import { readCheckInQr } from './check-in-code'
import { useCheckIn } from './use-check-in'

const bookingCopy = (who: string): CameraCopy => ({
  title: `Check in ${who}`,
  prompt: `Scan the QR on ${who}’s booking to check them in`,
  notOurs: 'That isn’t a Firespot booking QR.',
  otherOne: 'This QR is for a different booking. Check the booking number.',
  withoutPin: 'Check in without a PIN',
})

/** The shop's scanner on a booking, or the booking QR opened by a phone camera. */
export function CheckInScanner({ id, code }: { id: string; code: string | null }) {
  const close = useSafeBack(`/bookings/${id}`)
  const router = useRouter()
  const { booking, start } = useCheckIn(id)
  const who = firstName(booking?.customer.name)
  const submit = useCallback(
    (token: string, fail: (message: string) => void) =>
      start({ token }, (error) => fail(bookingErrorMessage(error, 'Couldn’t check them in'))),
    [start],
  )
  const toast = (error: unknown) =>
    showNotificationToast({
      message: bookingErrorMessage(error, 'Couldn’t check them in'),
      mode: 'error',
    })
  const withoutPin = () => start({ withoutPin: true }, toast)

  // Opened from the QR by a phone camera: check in with its code once loaded.
  const used = useRef(false)
  useEffect(() => {
    if (!code || !booking || used.current) return
    used.current = true
    start({ token: code }, (error) => {
      showNotificationToast({
        message: bookingErrorMessage(error, 'Couldn’t check them in'),
        mode: 'error',
      })
      router.replace(`/bookings/${id}/check-in`)
    })
  }, [booking, code, id, router, start])

  if (code) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }
  return (
    <HandOverCamera
      orderId={id}
      who={who}
      submit={submit}
      onClose={close}
      pinHref={`/bookings/${id}/check-in/pin`}
      onWithoutPin={withoutPin}
      copy={bookingCopy(who)}
      read={readCheckInQr}
    />
  )
}
