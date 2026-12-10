'use client'

import { useEffect, useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { toast } from 'sonner'
import { LoaderCircle, showNotificationToast } from '@/components/ui'
import { OrderPayScreen } from '@/components/orders/checkout/order-pay-screen'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import { PaystackRedirectingScreen } from '@/components/pay/paystack-redirecting-screen'
import { usePaystackRedirectState } from '@/hooks/usePaystackRedirectState'
import {
  cardFailureReason,
  paymentStartFailureReason,
} from '@/lib/utils/card-failure'
import { useDrawerStore } from '@/services/drawer'
import { useOrderCheckout, usePayCheckout } from '@/services/orders'
import { useCustomerSavedCards } from '@/services/sales/hooks'
import type { SavedCard } from '@/services/sales/interface'

type OrderRail = 'saved' | 'multiple'

const shopHref = (merchantId: string) =>
  `/business?businessId=${encodeURIComponent(merchantId)}`

interface CheckoutPaymentProps {
  /** Null until the customer is signed in. */
  id: string | null
  /** Under the items: "Pay by tomorrow, 3:10 PM" on a payment link. */
  timeNote?: string
  /** What an expired checkout says: an hour-old cart, or a 24-hour link. */
  expired?: { title: string; message: string }
}

const CART_EXPIRED = {
  title: 'This order has expired',
  message: 'It wasn’t paid for in time. Your items are still in your order at the shop.',
}

/**
 * Pays an order checkout: the pay screen, saved cards, Paystack channels and
 * the outcome screens. Used by checkout from "Your order" and by payment links.
 */
export function CheckoutPayment({ id, timeNote, expired = CART_EXPIRED }: CheckoutPaymentProps) {
  const router = useRouter()
  const isAuthenticated = Boolean(id)
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: checkout, isLoading, isError } = useOrderCheckout(id ?? undefined)
  const acceptsSavedCards = Boolean(checkout?.merchant.acceptsSavedCards)
  const { data: savedCards = [] } = useCustomerSavedCards(
    isAuthenticated && acceptsSavedCards,
  )
  const payCheckout = usePayCheckout()
  const { isRedirectingToPaystack, startPaystackRedirect } =
    usePaystackRedirectState()
  const [cardId, setCardId] = useState<string | undefined>()
  // Undefined until the customer picks: a saved card if they have one.
  const [pickedRail, setPickedRail] = useState<OrderRail | undefined>()
  const [channel, setChannel] = useState<string | undefined>()
  const [failure, setFailure] = useState<string | null>(null)

  const usableCards = acceptsSavedCards ? savedCards : []
  const savedCard: SavedCard | undefined =
    usableCards.find((card) => card.id === cardId) ?? usableCards[0]
  const rail: OrderRail =
    pickedRail ?? (savedCard ? 'saved' : 'multiple')

  useEffect(() => {
    if (checkout?.status === 'paid') {
      router.replace(`/checkout/status?id=${encodeURIComponent(checkout.id)}`)
    }
  }, [checkout?.status, checkout?.id, router])

  if (isRedirectingToPaystack) return <PaystackRedirectingScreen />

  if (isError) {
    return (
      <PaymentOutcomeScreen
        emoji="🤔"
        emojiLabel="Thinking face"
        title="We couldn’t find this order"
        message="It may belong to another account. Start again from the shop."
        actionLabel="Go home"
        onAction={() => router.push('/')}
        onOkay={() => router.push('/')}
      />
    )
  }

  if (isLoading || !checkout || checkout.status === 'paid') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  const backToShop = () => router.push(shopHref(checkout.merchant.id))

  if (checkout.status === 'expired') {
    return (
      <PaymentOutcomeScreen
        emoji="⏰"
        emojiLabel="Alarm clock"
        title={expired.title}
        message={expired.message}
        actionLabel="Back to the shop"
        onAction={backToShop}
        onOkay={backToShop}
      />
    )
  }

  if (failure) {
    return (
      <PaymentFailedScreen
        reason={failure}
        onOkay={() => setFailure(null)}
        onUseAnotherMethod={() => {
          setFailure(null)
          setPickedRail('multiple')
        }}
      />
    )
  }

  const channels = checkout.merchant.paystackChannels

  const pay = async (how: { cardId?: string; channel?: string }) => {
    try {
      const result = await payCheckout.mutateAsync({ id: checkout.id, ...how })
      if (result.status === 'redirect') {
        startPaystackRedirect()
        window.location.assign(result.authorizationUrl)
        return
      }
      router.replace(`/checkout/status?id=${encodeURIComponent(checkout.id)}`)
    } catch (error) {
      setFailure(
        how.cardId
          ? cardFailureReason(paymentStartFailureReason(error))
          : paymentStartFailureReason(error),
      )
    }
  }

  // As on QR payments: a saved card charges at once; otherwise the customer
  // picks a Paystack channel first.
  const payNow = () => {
    if (rail === 'saved' && savedCard) {
      void pay({ cardId: savedCard.id })
      return
    }
    if (channels.length === 0) {
      showNotificationToast({ message: 'No instant payment method is currently available.', mode: 'error' })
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
          void pay({ channel: picked })
        },
      },
    })
  }

  const openSavedCards = () =>
    openDrawer({
      type: 'saved-cards',
      direction: 'bottom',
      props: {
        savedCards: usableCards,
        selectedCardId: savedCard?.id,
        onSelectCard: (card: SavedCard) => {
          setCardId(card.id)
          setPickedRail('saved')
        },
        onAddNewCard: () => setPickedRail('multiple'),
        onBack: changeMethod,
      },
    })

  // Orders are paid through Paystack only, so no bank transfer option.
  function changeMethod() {
    openDrawer({
      type: 'rail-picker',
      direction: 'bottom',
      props: {
        savedCardPaymentsEnabled: acceptsSavedCards,
        isCustomerAuthenticated: true,
        hasSavedCards: usableCards.length > 0,
        selectedRail: rail,
        paystackChannels: channels,
        allowBankTransfer: false,
        onSelectRail: (picked: OrderRail) => setPickedRail(picked),
        onOpenSavedCards: openSavedCards,
      },
    })
  }

  const share = async () => {
    const url = `${window.location.origin}${shopHref(checkout.merchant.id)}`
    try {
      if (navigator.share) await navigator.share({ title: checkout.merchant.name, url })
      else {
        await navigator.clipboard.writeText(url)
        toast.success('Shop link copied')
      }
    } catch {
      // The customer closed the share sheet.
    }
  }

  return (
    <OrderPayScreen
      checkout={checkout}
      timeNote={timeNote}
      selectedRail={rail}
      savedCard={savedCard}
      onChangeMethod={changeMethod}
      onPay={payNow}
      onShare={() => void share()}
      onClose={backToShop}
      isPaying={payCheckout.isPending}
    />
  )
}
