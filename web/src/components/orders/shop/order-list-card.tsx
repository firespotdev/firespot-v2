'use client'

import Image from 'next/image'
import Link from 'next/link'
import { CaretRightIcon, NavigationArrowIcon, StorefrontIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { OrderListItem } from '@/services/orders'
import {
  fulfilmentLine,
  itemsLabel,
  nairaShort,
  nextStepLabel,
  placedLabel,
} from './order-format'

interface OrderListCardProps {
  order: OrderListItem
  /** Runs the card's main button: Confirm, Mark as ready, Send out … */
  onAction?: (order: OrderListItem) => void
  /** New orders: opens "Why are you cancelling?". */
  onCancel?: (order: OrderListItem) => void
  busy?: boolean
}

const PILL = 'h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold'

/** An order on the shop's Orders list, as drawn in Figma (Orders / New, Ongoing …). */
export function OrderListCard({ order, onAction, onCancel, busy }: OrderListCardProps) {
  const isNew = order.status === 'new'
  const label = isNew ? 'Confirm' : nextStepLabel(order)
  const showLine = order.status !== 'cancelled'
  const hasButtons = Boolean(label && onAction)

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#F1F1F1] bg-white p-4 shadow-[0_4px_8px_0_#0000000A]">
      <OrderCardHeader order={order} />

      {(hasButtons || showLine) && <div className="h-px bg-[#F1F1F1]" />}

      {hasButtons && (
        <div className="flex gap-2">
          {isNew && onCancel && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onCancel(order)}
              disabled={busy}
              className={cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')}
            >
              Cancel
            </Button>
          )}
          <Button
            type="button"
            onClick={() => onAction?.(order)}
            disabled={busy}
            className={cn(
              PILL,
              'text-white',
              isNew
                ? 'bg-[#24C166] hover:bg-[#24C166]/90'
                : 'bg-[#0075FF] hover:bg-[#0075FF]/90',
            )}
          >
            {label}
          </Button>
        </div>
      )}

      {showLine && <FulfilmentLine order={order} />}
    </div>
  )
}

function OrderCardHeader({ order }: { order: OrderListItem }) {
  const mode = order.fulfilment.mode === 'pickup' ? 'Pickup' : 'Delivery'
  return (
    <Link href={`/orders/${order.id}`} className="flex items-center gap-2">
      <OrderThumb src={order.imageUrl} />
      <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="truncate text-[13px] leading-4.5 font-bold text-[#111827] uppercase">
            Order {order.number}
          </p>
          <p className="truncate text-[12px] leading-4 font-medium text-[#6B7280]">
            {itemsLabel(order.itemCount)} . {mode}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5 pt-0.75">
          <p className="font-sofia-pro text-[15px] leading-3.75 font-medium tracking-[-0.6px] text-black">
            {nairaShort(order.total)}
          </p>
          <p className="text-[12px] leading-4 font-medium text-[#6B7280]">
            {placedLabel(order.placedAt)}
          </p>
        </div>
      </div>
      <CaretRightIcon weight="bold" className="size-4 shrink-0 text-[#BDBDBD]" aria-hidden />
    </Link>
  )
}

function FulfilmentLine({ order }: { order: OrderListItem }) {
  const Icon = order.fulfilment.mode === 'pickup' ? StorefrontIcon : NavigationArrowIcon
  return (
    <p className="flex items-start gap-1 text-[11px] leading-4 font-medium text-[#6B7280]">
      <Icon
        className={cn(
          'size-4 shrink-0 text-[#24C166]',
          order.fulfilment.mode !== 'pickup' && '-scale-x-100',
        )}
        aria-hidden
      />
      {fulfilmentLine(order.status, order.fulfilment)}
    </p>
  )
}

export function OrderThumb({ src }: { src?: string }) {
  return (
    <div className="relative size-9 shrink-0 overflow-hidden rounded-md bg-[#F1F1F1]">
      {src && <Image src={src} alt="" fill sizes="36px" className="object-cover" />}
      <div className="absolute inset-0 bg-linear-to-b from-black/0 to-black/30" />
    </div>
  )
}
