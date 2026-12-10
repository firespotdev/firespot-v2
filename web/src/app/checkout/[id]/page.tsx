'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { toast } from 'sonner'
import { LoaderCircle } from '@/components/ui'
import { OrderPayScreen } from '@/components/orders/checkout/order-pay-screen'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import { PaystackRedirectingScreen } from '@/components/pay/paystack-redirecting-screen'
import { useSignInOnce } from '@/hooks/use-sign-in-once'
import { usePaystackRedirectState } from '@/hooks/usePaystackRedirectState'
import {
  cardFailureReason,
  paymentStartFailureReason,
} from '@/lib/utils/card-failure'
import { useDrawerStore } from '@/services/drawer'
import { useOrderCheckout, usePayCheckout } from '@/services/orders'
import { useCustomerSavedCards } from '@/services/sales/hooks'
import type { SavedCard } from '@/services/sales/interface'

const shopHref = (merchantId: string) =>
  `/business?businessId=${encodeURIComponent(merchantId)}`

/** Pays for an order checkout made from "Your order". */
export default function OrderCheckoutPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const isAuthenticated = useSignInOnce()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: checkout, isLoading, isError } = useOrderCheckout(
    isAuthenticated ? id : undefined,
  )
  const acceptsSavedCards = Boolean(checkout?.merchant.acceptsSavedCards)
  const { data: savedCards = [] } = useCustomerSavedCards(
    isAuthenticated && acceptsSavedCards,
  )
  const payCheckout = usePayCheckout()
  const { isRedirectingToPaystack, startPaystackRedirect } =
    usePaystackRedirectState()
  // Undefined: the first saved card. Null: Paystack's own page.
  const [cardId, setCardId] = useState<string | null | undefined>()
  const [failure, setFailure] = useState<string | null>(null)

  const savedCard: SavedCard | undefined =
    cardId === null || !acceptsSavedCards
      ? undefined
      : (savedCards.find((card) => card.id === cardId) ?? savedCards[0])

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
        title="This order has expired"
        message="It wasn’t paid for in time. Your items are still in your order at the shop."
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
          setCardId(null)
        }}
      />
    )
  }

  const pay = async () => {
    try {
      const result = await payCheckout.mutateAsync({
        id: checkout.id,
        cardId: savedCard?.id,
      })
      if (result.status === 'redirect') {
        startPaystackRedirect()
        window.location.assign(result.authorizationUrl)
        return
      }
      router.replace(`/checkout/status?id=${encodeURIComponent(checkout.id)}`)
    } catch (error) {
      setFailure(
        savedCard
          ? cardFailureReason(paymentStartFailureReason(error))
          : paymentStartFailureReason(error),
      )
    }
  }

  const changeMethod =
    savedCards.length > 0 && acceptsSavedCards
      ? () =>
          openDrawer({
            type: 'saved-cards',
            direction: 'bottom',
            props: {
              savedCards,
              selectedCardId: savedCard?.id,
              onSelectCard: (card: SavedCard) => setCardId(card.id),
              onAddNewCard: () => setCardId(null),
            },
          })
      : undefined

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
      savedCard={savedCard}
      onChangeMethod={changeMethod}
      onPay={() => void pay()}
      onShare={() => void share()}
      onClose={backToShop}
      isPaying={payCheckout.isPending}
    />
  )
}
