'use client'

import { format, isToday, isTomorrow } from 'date-fns'
import { useRouter } from '@bprogress/next/app'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import type { OrderCheckout, PayLinkView } from '@/services/orders'

/** "Pay by tomorrow, 3:10 PM", as on the Pay later screen. */
export function payByLabel(expiresAt?: string): string | undefined {
  if (!expiresAt) return undefined
  const at = new Date(expiresAt)
  const time = format(at, 'h:mm a')
  if (isToday(at)) return `Pay by ${time}`
  if (isTomorrow(at)) return `Pay by tomorrow, ${time}`
  return `Pay by ${format(at, 'MMM d')}, ${time}`
}

export const shopHref = (merchantId: string) =>
  `/business?businessId=${encodeURIComponent(merchantId)}`

/**
 * The link's order in the pay screen's shape, before the customer has
 * chosen delivery or pickup and nothing is priced for them yet.
 */
export function linkPreview(view: PayLinkView): OrderCheckout {
  return {
    id: '',
    status: 'pending',
    merchant: {
      id: view.shop.id,
      name: view.shop.name ?? '',
      slug: view.shop.slug,
      imageUrl: view.shop.imageUrl,
      acceptsSavedCards: false,
      paystackChannels: [],
    },
    items: (view.items ?? []).map((item) => ({
      productId: item.productId ?? '',
      name: item.name,
      imageUrl: item.imageUrl,
      variantLabel: item.variantLabel,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    itemCount: view.itemCount ?? 0,
    fulfilment: { mode: 'pickup' },
    subtotal: view.subtotal ?? 0,
    vatRate: view.vatRate ?? 0,
    vat: view.vat ?? 0,
    deliveryFee: 0,
    total: view.total ?? 0,
    createdAt: '',
    expiresAt: view.expiresAt ?? '',
    order: null,
  }
}

/** Paid, archived, expired or broken links. */
export function PayLinkEnded({
  view,
  message,
}: {
  view?: PayLinkView
  /** Set when the link couldn't be opened at all. */
  message?: string
}) {
  const router = useRouter()
  const shop = view?.shop.name ?? 'the shop'
  const toShop = view ? () => router.push(shopHref(view.shop.id)) : () => router.push('/')
  const actionLabel = view ? 'Visit the shop' : 'Go home'

  const copy =
    !view || message
      ? {
          emoji: '🤔',
          label: 'Thinking face',
          title: 'This payment link doesn’t work',
          text: message ?? 'Check the link, or ask the shop to send it again.',
        }
      : view.state === 'paid'
        ? {
            emoji: '✅',
            label: 'Check mark',
            title: `Order ${view.number} is paid`,
            text: `${shop} has it. Track it from your Activity.`,
          }
        : view.state === 'expired'
          ? {
              emoji: '⏰',
              label: 'Alarm clock',
              title: 'This payment link has expired',
              text: `Ask ${shop} to send you a new one.`,
            }
          : {
              emoji: '🔒',
              label: 'Lock',
              title: 'This payment link no longer works',
              text: `${shop} closed it. Ask them if you still want the order.`,
            }

  return (
    <PaymentOutcomeScreen
      emoji={copy.emoji}
      emojiLabel={copy.label}
      title={copy.title}
      message={copy.text}
      actionLabel={actionLabel}
      onAction={toShop}
      onOkay={toShop}
    />
  )
}
