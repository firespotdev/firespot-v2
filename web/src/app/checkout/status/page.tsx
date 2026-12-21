'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { LoaderCircle } from '@/components/ui'
import { CheckoutSignIn } from '@/components/orders/checkout/checkout-sign-in'
import { OrderPlacedScreen } from '@/components/orders/checkout/order-placed-screen'
import { PaymentFailedScreen } from '@/components/pay/payment-failed-screen'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import { useSignInOnce } from '@/hooks/use-sign-in-once'
import { useDeleteCustomerCartDraft } from '@/services/customer-actions'
import { useDrawerStore } from '@/services/drawer'
import {
  useCheckoutFulfilmentStore,
  useOrderCheckout,
  type OrderCheckout,
} from '@/services/orders'
import { usePurchaseCartStore } from '@/services/pay/purchaseCartSlice'

const STILL_WAITING_MS = 30_000
/** The order whose success screen the customer left with Continue shopping. */
const LEFT_KEY = 'firespot:order-success-left'

/** Coming back to a success screen already left for Activity goes home instead. */
function useHomeOnReturn(id?: string) {
  const router = useRouter()
  // Rendered on the client only: useSearchParams keeps this page out of the server render.
  const [returning] = useState(
    () => typeof window !== 'undefined' && !!id && sessionStorage.getItem(LEFT_KEY) === id,
  )
  useEffect(() => {
    if (!returning) return
    sessionStorage.removeItem(LEFT_KEY)
    router.replace('/')
  }, [returning, router])
  return returning
}

/** True once a payment has stayed unconfirmed for a while. */
function useStillWaiting(pending: boolean) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setLate(true), STILL_WAITING_MS)
    return () => clearTimeout(timer)
  }, [pending])
  return pending && late
}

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

/** The paid order's items are out of the cart, and its draft is gone. */
function useClearPaidCart(checkout?: OrderCheckout) {
  const deleteCartDraft = useDeleteCustomerCartDraft()
  const cleared = useRef(false)
  useEffect(() => {
    if (checkout?.status !== 'paid' || cleared.current) return
    cleared.current = true
    usePurchaseCartStore.getState().clear()
    useCheckoutFulfilmentStore.getState().clear()
    deleteCartDraft.mutate(checkout.merchant.id)
  }, [checkout, deleteCartDraft])
}

function CheckoutStatus() {
  const id = useSearchParams().get('id') ?? undefined
  const router = useRouter()
  const isAuthenticated = useSignInOnce()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: checkout, isError } = useOrderCheckout(
    isAuthenticated ? id : undefined,
    true,
  )
  useClearPaidCart(checkout)
  const stillWaiting = useStillWaiting(checkout?.status === 'pending')
  const returning = useHomeOnReturn(id)

  if (returning) return <Waiting text="" />
  if (!id || isError) {
    return <Waiting text="We couldn’t find this order." />
  }
  if (!isAuthenticated) return <CheckoutSignIn />
  if (stillWaiting && checkout) {
    // Paystack says nothing was paid yet: the customer may have left its page.
    const backToPay = () =>
      router.replace(`/checkout/${encodeURIComponent(checkout.id)}`)
    return (
      <PaymentOutcomeScreen
        emoji="⏳"
        emojiLabel="Hourglass"
        title="We haven’t received your payment yet"
        message="If you paid, your order will appear here as soon as it’s confirmed. Otherwise, try paying again."
        actionLabel="Pay again"
        onAction={backToPay}
        onOkay={backToPay}
      />
    )
  }
  if (!checkout || checkout.status === 'pending') {
    return <Waiting text="Confirming your payment…" />
  }

  const shop = `/business?businessId=${encodeURIComponent(checkout.merchant.id)}`
  const payAgain = () => router.replace(`/checkout/${encodeURIComponent(checkout.id)}`)

  if (checkout.status !== 'paid') {
    return (
      <PaymentFailedScreen
        reason={
          checkout.status === 'expired'
            ? 'This order expired before it was paid for.'
            : (checkout.failureReason ??
              'Your payment couldn’t be completed. Try again or use another payment method.')
        }
        onOkay={payAgain}
        onUseAnotherMethod={payAgain}
      />
    )
  }

  return (
    <OrderPlacedScreen
      checkout={checkout}
      onDone={() =>
        router.push(checkout.order ? `/activity/orders/${checkout.order.id}` : '/')
      }
      onContinueShopping={() => {
        sessionStorage.setItem(LEFT_KEY, checkout.id)
        router.push('/activity')
      }}
      onFeedback={() => router.push(`${shop}&tab=feedback`)}
      onDetails={() =>
        openDrawer({
          type: 'sale-items',
          props: {
            items: checkout.items.map((item) => ({
              productId: item.productId,
              productName: item.name,
              productImageUrl: item.imageUrl,
              price: item.unitPrice,
              quantity: item.quantity,
              selectedVariant: item.variantLabel
                ? { label: item.variantLabel }
                : undefined,
            })),
          },
        })
      }
    />
  )
}

/** Where Paystack, and a saved-card payment, return to. */
export default function CheckoutStatusPage() {
  return (
    <Suspense fallback={<Waiting text="Confirming your payment…" />}>
      <CheckoutStatus />
    </Suspense>
  )
}
