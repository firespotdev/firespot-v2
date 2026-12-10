'use client'

import { useState } from 'react'
import { showNotificationToast } from '@/components/ui'
import {
  ShopOrdersApi,
  useShopOrderAction,
  type OrderListItem,
  type ShopOrder,
} from '@/services/orders'
import { orderErrorMessage } from './order-errors'

/** Which call a list card's button makes; null means open the order. */
function actionFor(order: OrderListItem) {
  const { status, fulfilment } = order
  if (status === 'new') return ShopOrdersApi.confirm
  if (status === 'preparing') {
    // A delivery order needs Delivery via first, chosen on the order.
    return fulfilment.mode === 'pickup' || fulfilment.deliveredBy
      ? ShopOrdersApi.markReady
      : null
  }
  if (status === 'ready' && fulfilment.mode === 'delivery') {
    return ShopOrdersApi.sendOut
  }
  return null
}

const DONE: Record<string, string> = {
  preparing: 'Order confirmed. Pack it, then mark it ready.',
  ready: 'Marked as ready',
  on_the_way: 'Sent out for delivery',
}

/** Runs a card's button on the Orders list, or opens the order. */
export function useShopListAction() {
  const [busyId, setBusyId] = useState<string | null>(null)
  const mutation = useShopOrderAction((order: OrderListItem) => {
    const action = actionFor(order)
    return action ? action(order.id) : Promise.reject(new Error('open'))
  })

  const run = (order: OrderListItem, open: () => void) => {
    if (!actionFor(order)) {
      open()
      return
    }
    setBusyId(order.id)
    mutation.mutate(order, {
      onSuccess: (updated: ShopOrder) =>
        showNotificationToast({ message: DONE[updated.status] ?? 'Updated' }),
      onError: (error) =>
        showNotificationToast({ message: orderErrorMessage(error) }),
      onSettled: () => setBusyId(null),
    })
  }

  return { run, busyId }
}
