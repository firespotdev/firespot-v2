'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { LoaderCircle, showNotificationToast } from '@/components/ui'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import { PaystackRedirectingScreen } from '@/components/pay/paystack-redirecting-screen'
import { usePaystackRedirectState } from '@/hooks/usePaystackRedirectState'
import { useDrawerStore } from '@/services/drawer'
import { useBooking, usePayBooking } from '@/services/bookings'
import { bookingErrorMessage, isTimeTaken } from './api-error'
import { DepositPayScreen } from './deposit-pay-screen'

const statusHref = (id: string) => `/book/status?id=${encodeURIComponent(id)}`

/** Pays a held booking's deposit through Paystack. */
export function DepositPayment({ id }: { id: string }) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: booking, isLoading, isError } = useBooking(id)
  const payBooking = usePayBooking()
  const { isRedirectingToPaystack, startPaystackRedirect } =
    usePaystackRedirectState()
  const [channel, setChannel] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | null>(null)
  const [taken, setTaken] = useState(false)
  const sent = booking?.status === 'requested' || booking?.status === 'confirmed'
  // Nothing to pay yet, or any more: the booking's own page says why.
  const elsewhere =
    booking !== undefined &&
    !sent &&
    !['held', 'expired', 'quoted'].includes(booking.status)

  useEffect(() => {
    if (sent) router.replace(statusHref(id))
    else if (elsewhere) {
      router.replace(`/activity/bookings/${encodeURIComponent(id)}`)
    }
  }, [sent, elsewhere, id, router])

  if (isRedirectingToPaystack) return <PaystackRedirectingScreen />

  const shopHref = booking
    ? `/business?businessId=${encodeURIComponent(booking.merchant.id)}&tab=services`
    : '/home'

  if (isError || taken) {
    const back = () =>
      router.push(booking ? `/book?businessId=${encodeURIComponent(booking.merchant.id)}` : '/home')
    return (
      <PaymentOutcomeScreen
        emoji={taken ? '😢' : '🤔'}
        emojiLabel={taken ? 'Crying face' : 'Thinking face'}
        title={taken ? 'That time was just taken' : 'We couldn’t find this booking'}
        message={
          taken
            ? 'Someone booked it while you were paying. You haven’t been charged.'
            : 'It may belong to another account. Start again from the shop.'
        }
        actionLabel={taken ? 'Pick another time' : 'Go home'}
        onAction={back}
        onOkay={back}
      />
    )
  }

  if (isLoading || !booking || sent || elsewhere) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  if (failure) {
    return (
      <PaymentFailedScreen
        reason={failure}
        onOkay={() => setFailure(null)}
        onUseAnotherMethod={() => setFailure(null)}
      />
    )
  }

  const channels = booking.merchant.paystackChannels ?? []

  const pay = async (picked: string) => {
    try {
      const result = await payBooking.mutateAsync({ id, channel: picked })
      if (result.status === 'redirect') {
        startPaystackRedirect()
        window.location.assign(result.authorizationUrl)
        return
      }
      router.replace(statusHref(id))
    } catch (error) {
      if (isTimeTaken(error)) {
        setTaken(true)
        return
      }
      setFailure(
        bookingErrorMessage(
          error,
          'We couldn’t start this payment. Try again or use another payment method.',
        ),
      )
    }
  }

  const pickChannel = () => {
    if (channels.length === 0) {
      showNotificationToast({
        message: 'No instant payment method is currently available.',
        mode: 'error',
      })
      return
    }
    openDrawer({
      type: 'channel-picker',
      direction: 'bottom',
      props: {
        selectedChannel:
          channel && channels.includes(channel) ? channel : channels[0],
        availableChannels: channels,
        onSelectChannel: (picked: string) => {
          setChannel(picked)
          void pay(picked)
        },
      },
    })
  }

  return (
    <DepositPayScreen
      booking={booking}
      onPay={pickChannel}
      onChangeMethod={pickChannel}
      onClose={() => router.push(shopHref)}
      isPaying={payBooking.isPending}
    />
  )
}
