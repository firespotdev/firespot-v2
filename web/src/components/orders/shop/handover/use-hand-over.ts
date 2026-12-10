'use client'

import { useRouter } from '@bprogress/next/app'
import { showNotificationToast } from '@/components/ui'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'

type Proof = { token: string } | { pin: string }

/** Closes the order with a QR or PIN, then returns to it. */
export function useHandOver(orderId: string) {
  const router = useRouter()
  const mutation = useShopOrderAction((proof: Proof) =>
    ShopOrdersApi.handOver(orderId, proof),
  )
  const done = (order: ShopOrder) => {
    showNotificationToast({
      message: order.fulfilment.mode === 'pickup' ? 'Handed over' : 'Delivered',
    })
    router.replace(`/orders/${orderId}`)
  }
  return { ...mutation, done }
}
