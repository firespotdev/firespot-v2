'use client'

import Link from 'next/link'
import { format } from 'date-fns'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { itemsLabel } from '@/components/orders/shop/order-format'
import { useMyOrders, type MyOrderListItem } from '@/services/orders'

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
          <Link
            key={order.id}
            href={`/activity/orders/${order.id}`}
            className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <MerchantAvatar
              profilePhotoUrl={order.shop.imageUrl}
              alt={order.shop.name || 'Shop'}
              size={48}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-bold text-black">{title}</span>
              <span className="mt-0.5 block truncate text-[13px] font-medium text-[#00000099]">
                {line}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#868788]" />
          </Link>
        )
      })}
    </>
  )
}
