'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { CheckoutPayment } from '@/components/orders/checkout/checkout-payment'
import { OrderPayScreen } from '@/components/orders/checkout/order-pay-screen'
import {
  PayLinkEnded,
  linkPreview,
  payByLabel,
  shopHref,
} from '@/components/orders/checkout/pay-link-screens'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { LoaderCircle } from '@/components/ui'
import { usePaymentAuth } from '@/hooks/use-payment-auth'
import { useSignInOnce } from '@/hooks/use-sign-in-once'
import { shareOrCopy } from '@/lib/utils/share-or-copy'
import { useDrawerStore } from '@/services/drawer'
import {
  useCreateCheckout,
  usePayLink,
  type CheckoutFulfilment,
  type CheckoutLine,
  type PayLinkView,
} from '@/services/orders'

const LINK_EXPIRED = {
  title: 'This payment link has expired',
  message: 'Ask the shop to send you a new one.',
}

const linkLines = (view: PayLinkView): CheckoutLine[] =>
  (view.items ?? [])
    .filter((item) => item.productId)
    .map((item) => ({
      productId: item.productId ?? '',
      quantity: item.quantity,
      valueIds: item.valueIds,
    }))

/** The seller's choice, in the shape checkout sends. The server uses its own. */
const sellerChoice = (view: PayLinkView): CheckoutFulfilment | null => {
  const chosen = view.fulfilment
  if (!chosen) return null
  return chosen.mode === 'delivery'
    ? {
        mode: 'delivery',
        areaId: chosen.areaId ?? '',
        areaName: chosen.areaName ?? '',
        fee: 0,
        address: chosen.address ?? '',
      }
    : { mode: 'pickup', spotId: chosen.spotId ?? '', spotName: chosen.spotName ?? '' }
}

const Loading = () => (
  <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F8]">
    <LoaderCircle innerBg="#F4F6F8" />
  </div>
)

/** Pay later: an order the shop made, paid from the link they sent. */
export default function PayLinkPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: view, isLoading, isError } = usePayLink(token)
  // Only ask to sign in when there is something to pay.
  const isAuthenticated = useSignInOnce(view?.state === 'open')
  const ensureIdentity = usePaymentAuth()
  const create = useCreateCheckout()
  const [checkoutId, setCheckoutId] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const started = useRef(false)

  const start = (fulfilment: CheckoutFulfilment) => {
    if (!view) return
    create.mutate(
      { merchantId: view.shop.id, items: linkLines(view), fulfilment, linkToken: token },
      {
        onSuccess: (checkout) => setCheckoutId(checkout.id),
        onError: (error) => setFailure(orderErrorMessage(error)),
      },
    )
  }

  // The shop already chose delivery or pickup: go straight to paying.
  useEffect(() => {
    if (!isAuthenticated || !view || view.state !== 'open' || started.current) return
    const chosen = sellerChoice(view)
    if (!chosen) return
    started.current = true
    start(chosen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, view])

  if (isLoading) return <Loading />
  if (isError || !view) return <PayLinkEnded />
  if (view.state !== 'open') return <PayLinkEnded view={view} />
  if (failure) return <PayLinkEnded view={view} message={failure} />

  const timeNote = payByLabel(view.expiresAt)
  if (checkoutId) {
    return <CheckoutPayment id={checkoutId} timeNote={timeNote} expired={LINK_EXPIRED} />
  }
  // Signed out (the sign-in sheet was closed): stay on the order, so Pay can ask again.
  if ((view.fulfilment && isAuthenticated) || create.isPending) return <Loading />

  const openFulfilment = () =>
    openDrawer({
      type: 'checkout-fulfilment',
      direction: 'bottom',
      props: { merchantId: view.shop.id, lines: linkLines(view), onChoose: start },
    })

  /** Pay: sign in first if needed. With the shop's choice, paying starts by itself. */
  const pay = async () => {
    if (!isAuthenticated && !(await ensureIdentity())) return
    if (!view.fulfilment) openFulfilment()
  }

  return (
    <OrderPayScreen
      checkout={linkPreview(view)}
      fulfilmentNote="plus delivery, or free pickup"
      timeNote={timeNote}
      selectedRail="multiple"
      onChangeMethod={() => void pay()}
      onPay={() => void pay()}
      onShare={() =>
        void shareOrCopy(`${window.location.origin}${shopHref(view.shop.id)}`)
      }
      onClose={() => router.push(shopHref(view.shop.id))}
      isPaying={false}
    />
  )
}
