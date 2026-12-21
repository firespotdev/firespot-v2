'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from '@bprogress/next/app'
import { CheckoutFulfilmentDrawer } from '@/components/orders/checkout/checkout-fulfilment-drawer'
import { nairaExact } from '@/components/orders/checkout/order-totals'
import { payByLabel } from '@/components/orders/checkout/pay-link-screens'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { showNotificationToast } from '@/components/ui'
import { shareOrCopy } from '@/lib/utils/share-or-copy'
import { useDrawerStore } from '@/services/drawer'
import {
  useCheckoutChoices,
  useSendDraft,
  type CheckoutFulfilment,
  type DraftLine,
  type SentDraft,
} from '@/services/orders'
import { useProducts } from '@/services/products/hooks'
import { useUserProfile } from '@/services/users'
import { addLine, availableOf, changeLine, quantityOf, toCheckoutLines } from './order-lines'
import { PickItemsStep } from './pick-items-step'
import { ReviewStep } from './review-step'

export interface OrderCustomer {
  name?: string
  phone: string
  photoUrl?: string
}

interface CreateOrderDrawerProps {
  customer: OrderCustomer
  /** Set when reopening a draft to change it and send a fresh link. */
  draftId?: string
  initialLines?: DraftLine[]
  initialFulfilment?: CheckoutFulfilment | null
}

type Step = 'items' | 'review' | 'fulfilment'

/** "Order #004 from Theatre of Dreams: NGN 2,687.50. Pay by tomorrow, 3:10 PM. <link>" */
const linkMessage = (sent: SentDraft, shopName?: string) => {
  const from = shopName ? ` from ${shopName}` : ''
  return `Order ${sent.number}${from}: ${nairaExact(sent.total)}. ${payByLabel(sent.expiresAt)}. ${sent.url}`
}

/**
 * Create order: pick items, review, and send the customer a payment link.
 * The steps sit in one sheet, so nothing stacks.
 */
export function CreateOrderDrawer({
  customer,
  draftId,
  initialLines = [],
  initialFulfilment = null,
}: CreateOrderDrawerProps) {
  const router = useRouter()
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)
  const { data: profile } = useUserProfile()
  const [lines, setLines] = useState<DraftLine[]>(initialLines)
  const [fulfilment, setFulfilment] = useState<CheckoutFulfilment | null>(initialFulfilment)
  const [step, setStep] = useState<Step>(initialLines.length > 0 ? 'review' : 'items')
  // A reopened draft starts on Review, so closing it leaves; otherwise
  // closing Review returns to the items it was opened from.
  const [startedOnReview] = useState(initialLines.length > 0)
  const checkoutLines = toCheckoutLines(lines)
  const { data: choices } = useCheckoutChoices(
    profile?.id,
    checkoutLines.length > 0 ? checkoutLines : null,
  )
  // The whole catalogue, for its stock: a reopened draft skips Pick items.
  const { data: products } = useProducts()
  const send = useSendDraft()
  const holder = useRef<HTMLDivElement>(null)

  // The sheet keeps its scroll between steps; each step starts at its top.
  useLayoutEffect(() => {
    holder.current?.closest('[data-vaul-drawer]')?.scrollTo({ top: 0 })
  }, [step])
  const hold = (content: ReactNode) => (
    <div ref={holder} className="contents">
      {content}
    </div>
  )

  const sendLink = async () => {
    try {
      const sent = await send.mutateAsync({
        id: draftId,
        input: {
          customerName: customer.name,
          customerPhone: customer.phone,
          items: checkoutLines,
          fulfilment: fulfilment ?? undefined,
        },
      })
      const shared = await shareOrCopy(linkMessage(sent, profile?.businessName))
      showNotificationToast({
        message:
          shared === 'copied'
            ? 'Payment link copied. Send it to your customer.'
            : `Order ${sent.number} saved in Drafts`,
      })
      closeAllDrawers()
      router.push('/orders?tab=drafts')
    } catch (error) {
      showNotificationToast({ message: orderErrorMessage(error), mode: 'error' })
    }
  }

  // Until the catalogue loads the server is the only check, as for a product
  // that is no longer in it.
  const canIncrease = (line: DraftLine) => {
    const product = products?.find((entry) => entry._id === line.productId)
    return !product || quantityOf(lines, line.productId) < availableOf(product)
  }

  const changeQuantity = (key: string, delta: number) => {
    const next = changeLine(lines, key, delta)
    setLines(next)
    if (next.length === 0) setStep('items')
  }

  if (step === 'fulfilment' && profile?.id) {
    return hold(
      <CheckoutFulfilmentDrawer
        merchantId={profile.id}
        lines={checkoutLines}
        initialTab={fulfilment?.mode ?? (choices?.delivery ? 'delivery' : 'pickup')}
        onChoose={(picked) => {
          setFulfilment(picked)
          setStep('review')
        }}
        onClose={() => setStep('review')}
      />,
    )
  }

  if (step === 'review' && lines.length > 0) {
    return hold(
      <ReviewStep
        lines={lines}
        vatRate={choices?.vatRate ?? 0.075}
        shopName={choices?.merchantName}
        fulfilment={fulfilment}
        sending={send.isPending}
        onChange={changeQuantity}
        canIncrease={canIncrease}
        onAddMore={() => setStep('items')}
        onChooseFulfilment={() => setStep('fulfilment')}
        onSend={() => void sendLink()}
        onClose={startedOnReview ? closeAllDrawers : () => setStep('items')}
      />,
    )
  }

  return hold(
    <PickItemsStep
      customer={customer}
      lines={lines}
      onAdd={(product, variant, quantity) =>
        setLines((current) => addLine(current, product, variant, quantity))
      }
      onReview={() => setStep('review')}
      onClose={closeAllDrawers}
    />,
  )
}
