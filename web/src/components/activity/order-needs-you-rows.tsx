'use client'

import { format } from 'date-fns'
import { itemsLabel } from '@/components/orders/shop/order-format'
import { useMyOrders, type MyOrderListItem } from '@/services/orders'
import { NeedsYouRow } from './needs-you-row'

/** Orders the customer should keep an eye on: waiting, ready, on the way. */
export function useOpenOrders(enabled: boolean): MyOrderListItem[] {
  const { data } = useMyOrders()
  if (!enabled) return []
  const open = (data ?? []).filter((order) =>
    ['new', 'preparing', 'ready', 'on_the_way'].includes(order.status),
  )
  // A change waiting for an answer goes first: it applies on its own after an hour.
  return [...open.filter((o) => o.changeDeadline), ...open.filter((o) => !o.changeDeadline)]
}

function rowText(order: MyOrderListItem) {
  if (order.changeDeadline) {
    return {
      title: 'Shop changed your order',
      line: `Answer by ${format(new Date(order.changeDeadline), 'h:mm a')}`,
    }
  }
  if (order.status === 'new') {
    return { title: 'Order pending', line: 'Waiting for the shop to confirm' }
  }
  return {
    title: order.shop.name || 'Shop',
    line: `Order ${order.number} · ${itemsLabel(order.itemCount)}`,
  }
}

/** "Needs you" rows for open orders, styled like the other action rows. */
export function OrderNeedsYouRows({ orders }: { orders: MyOrderListItem[] }) {
  return (
    <>
      {orders.map((order) => {
        const { title, line } = rowText(order)
        return (
          <NeedsYouRow
            key={order.id}
            href={`/activity/orders/${order.id}`}
            ownerId={order.shop.id}
            imageUrl={order.shop.imageUrl}
            imageAlt={order.shop.name || 'Shop'}
            title={title}
            line={line}
            badge={title === order.shop.name ? order.shop.verificationLevel : undefined}
          />
        )
      })}
    </>
  )
}
