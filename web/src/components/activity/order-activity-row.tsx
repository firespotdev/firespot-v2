'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'
import type { MyOrderListItem, OrderStatus } from '@/services/orders'
import { itemsLabel, ngn } from '@/components/orders/shop/order-format'

const STATUS: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Waiting for the shop', className: 'text-[#B26B00]' },
  preparing: { label: 'Preparing', className: 'text-[#0062D6]' },
  ready: { label: 'Ready', className: 'text-[#0062D6]' },
  on_the_way: { label: 'On the way', className: 'text-[#0062D6]' },
  completed: { label: 'Completed', className: 'text-[#1C9E52]' },
  cancelled: { label: 'Cancelled', className: 'text-[#00000066]' },
}

const statusFor = (order: MyOrderListItem) => {
  if (order.changeDeadline) return { ...STATUS.new, label: 'Waiting for you' }
  return order.status === 'ready' && order.fulfilment.mode === 'pickup'
    ? { ...STATUS.ready, label: 'Ready for pickup' }
    : STATUS[order.status]
}

/** One of the customer's orders, opening its tracking page. */
export function OrderActivityRow({ order }: { order: MyOrderListItem }) {
  const shop = order.shop.name || 'Shop'
  const status = statusFor(order)
  return (
    <Link href={`/activity/orders/${order.id}`} className="flex w-full items-center gap-3 text-left">
      <MerchantAvatar
        profilePhotoUrl={order.shop.imageUrl}
        alt={shop}
        size={48}
        ownerId={order.shop.id}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-black">{shop}</p>
        <p className="mt-0.5 truncate text-xs font-medium text-[#00000066]">
          Order {order.number} · {itemsLabel(order.itemCount)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="text-right">
          <p className="text-[14px] font-bold text-black">{ngn(order.total).replace('NGN ', '₦')}</p>
          <p className={cn('mt-0.5 text-xs font-medium', status.className)}>{status.label}</p>
        </div>
        <ChevronRight className="h-4 w-4 text-[#C7C7CC]" />
      </div>
    </Link>
  )
}
