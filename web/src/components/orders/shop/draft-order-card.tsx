'use client'

import { CaretRightIcon, NavigationArrowIcon, StorefrontIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { OrderListItem } from '@/services/orders'
import { OrderThumb } from './order-list-card'
import { deliveryPlace, hasPassed, itemsLabel, nairaShort, placedLabel } from './order-format'

interface DraftOrderCardProps {
  order: OrderListItem
  onArchive: () => void
  onCreate: () => void
  busy?: boolean
}

const PILL = 'h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold'

const howLabel = (order: OrderListItem) =>
  order.payLink?.customerChooses
    ? 'Customer chooses'
    : order.fulfilment.mode === 'pickup'
      ? 'Pickup'
      : 'Delivery'

const howLine = (order: OrderListItem) => {
  if (order.payLink?.customerChooses) return 'The customer chooses delivery or pickup'
  if (order.fulfilment.mode === 'pickup') {
    return `Pickup at ${order.fulfilment.spotName ?? 'the shop'}`
  }
  return `Delivering to ${deliveryPlace(order.fulfilment) || 'the customer'}.`
}

/** An unpaid seller-created order on the Drafts tab, as drawn (Orders / Drafts). */
export function DraftOrderCard({ order, onArchive, onCreate, busy }: DraftOrderCardProps) {
  const pickup = !order.payLink?.customerChooses && order.fulfilment.mode === 'pickup'
  const Icon = pickup ? StorefrontIcon : NavigationArrowIcon
  const expired = hasPassed(order.payLink?.expiresAt)

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#F1F1F1] bg-white p-4 shadow-[0_4px_8px_0_#0000000A]">
      <Button
        type="button"
        variant="ghost"
        onClick={onCreate}
        disabled={busy}
        className="h-auto w-full justify-start gap-2 p-0 text-left hover:bg-transparent"
      >
        <OrderThumb src={order.imageUrl} />
        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="truncate text-[13px] leading-4.5 font-bold text-[#111827] uppercase">
              Order {order.number}
            </p>
            <p className="truncate text-[12px] leading-4 font-medium text-[#6B7280]">
              {itemsLabel(order.itemCount)} . {howLabel(order)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5 pt-0.75">
            <p className="font-sofia-pro text-[15px] leading-3.75 font-medium tracking-[-0.6px] text-black">
              {nairaShort(order.total)}
            </p>
            <p className="text-[12px] leading-4 font-medium text-[#6B7280]">
              {expired ? 'Link expired' : placedLabel(order.payLink?.sentAt ?? order.placedAt)}
            </p>
          </div>
        </div>
        <CaretRightIcon weight="bold" className="size-4 shrink-0 text-[#BDBDBD]" aria-hidden />
      </Button>

      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={onArchive}
          disabled={busy}
          className={cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')}
        >
          Archive
        </Button>
        <Button
          type="button"
          onClick={onCreate}
          disabled={busy}
          className={cn(PILL, 'bg-[#24C166] text-white hover:bg-[#24C166]/90')}
        >
          Create order
        </Button>
      </div>

      <div className="h-px bg-[#F1F1F1]" />

      <p className="flex items-start gap-1 text-[11px] leading-4 font-medium text-[#6B7280]">
        <Icon
          className={cn('size-4 shrink-0 text-[#24C166]', !pickup && '-scale-x-100')}
          aria-hidden
        />
        {howLine(order)}
      </p>
    </div>
  )
}
