'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { LoaderCircle, showNotificationToast } from '@/components/ui'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaystackRedirectingScreen } from '@/components/pay/paystack-redirecting-screen'
import { usePaystackRedirectState } from '@/hooks/usePaystackRedirectState'
import { useDrawerStore } from '@/services/drawer'
import { useBooking, usePayBookingBalance } from '@/services/bookings'
import { bookingErrorMessage } from './api-error'
import { DepositPayScreen } from './deposit-pay-screen'

/** Pays the balance the shop asked for on the day, through Paystack. */
export function BalancePayment({ id }: { id: string }) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: booking, isLoading } = useBooking(id)
  const payBalance = usePayBookingBalance()
  const { isRedirectingToPaystack, startPaystackRedirect } = usePaystackRedirectState()
  const [channel, setChannel] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | null>(null)
  const request = booking?.balanceRequest
  const bookingHref = `/activity/bookings/${id}`

  // Nothing asked for (paid, or not asked yet): the booking says where it stands.
  useEffect(() => {
    if (booking && !request) router.replace(bookingHref)
  }, [booking, request, bookingHref, router])

  if (isRedirectingToPaystack) return <PaystackRedirectingScreen />
  if (isLoading || !booking || !request) {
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
      const result = await payBalance.mutateAsync({ id, channel: picked })
      if (result.status === 'redirect') {
        startPaystackRedirect()
        window.location.assign(result.authorizationUrl)
        return
      }
      router.replace(bookingHref)
    } catch (error) {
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
        selectedChannel: channel && channels.includes(channel) ? channel : channels[0],
        availableChannels: channels,
        onSelectChannel: (picked: string) => {
          setChannel(picked)
          void pay(picked)
        },
      },
    })
  }
  const share = () => {
    const url = request.payUrl
    if (navigator.share) {
      void navigator.share({ title: 'Firespot Pay', url }).catch(() => undefined)
      return
    }
    void navigator.clipboard.writeText(url)
    showNotificationToast({ message: 'Payment link copied' })
  }

  return (
    <DepositPayScreen
      booking={booking}
      balance={{ amount: request.amount, requestedAt: request.requestedAt }}
      onPay={pickChannel}
      onChangeMethod={pickChannel}
      onClose={() => router.push(bookingHref)}
      onShare={share}
      isPaying={payBalance.isPending}
    />
  )
}
