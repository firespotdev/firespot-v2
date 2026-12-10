'use client'

import { useMutation } from '@tanstack/react-query'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { ShopOrdersApi, type ShopOrder } from '@/services/orders'
import { PILL_CLASS } from '../order-card-parts'
import { orderErrorMessage } from '../order-errors'
import { deliveryPlace } from '../order-format'

/** "Order #001 to 32 Ajose Adeogun Street. Open this at the door to hand it over: …" */
const riderMessage = (order: ShopOrder, url: string) =>
  `You have a delivery. Order ${order.number} to ${deliveryPlace(order.fulfilment)}. Open this at the door to hand it over: ${url}`

async function shareOrCopy(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  await navigator.clipboard.writeText(text)
  return 'copied'
}

/**
 * Sends the rider their handover link from the shop's phone, through any app.
 * Firespot's own WhatsApp and SMS sending comes later.
 */
export function ShareRiderLink({ order }: { order: ShopOrder }) {
  const share = useMutation({
    mutationFn: async () => {
      const link = await ShopOrdersApi.riderLink(order.id)
      return shareOrCopy(riderMessage(order, link.url))
    },
    onSuccess: (result) => {
      if (result === 'copied') {
        showNotificationToast({ message: 'Link copied. Send it to your rider.' })
      }
    },
    onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
  })
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={share.isPending}
      onClick={() => share.mutate()}
      className={`${PILL_CLASS} h-auto w-auto hover:bg-[#E9EBED]`}
    >
      {share.isPending ? <Spinner /> : 'SHARE'}
    </Button>
  )
}
