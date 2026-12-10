import { format } from 'date-fns'
import { BasketIcon, CheckIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { MyOrder, ShopOrder } from '@/services/orders'
import { channelLabel, itemsLabel, ngn } from './order-format'
import { OrderSection } from './order-sections'

interface Step {
  title: string
  detail: string
  aside?: string
  done: boolean
  green?: boolean
}

const when = (value?: string) =>
  value ? format(new Date(value), 'MMM d, yyyy . h:mm a') : ''

/** The order's path so far and the steps still ahead. */
export function orderSteps(order: ShopOrder | MyOrder, side: 'shop' | 'customer'): Step[] {
  const at = (type: string) => order.timeline.find((entry) => entry.type === type)?.at
  const pickup = order.fulfilment.mode === 'pickup'
  const paidAt = at('paid') ?? order.placedAt
  const steps: Step[] = [
    { title: 'Order received', detail: when(order.placedAt), aside: itemsLabel(order.itemCount), done: true },
    {
      title: `Paid . via ${channelLabel(order.paymentChannel)}`,
      detail: when(paidAt),
      aside: ngn(order.total).replace('.00', ''),
      done: true,
      green: true,
    },
  ]
  if (order.status === 'cancelled') {
    const cancelled = order.timeline.at(-1)
    return [
      ...steps,
      {
        title: 'Order cancelled',
        detail: order.refund ? `Refund ${order.refund.status === 'processed' ? 'sent' : 'on its way'}` : when(cancelled?.at),
        done: true,
      },
    ]
  }
  const confirmed = at('confirmed')
  const ready = at('ready')
  const sentOut = at('sent_out')
  const closed = at('handed_over') ?? at('auto_completed')
  steps.push(
    {
      title: confirmed ? 'Order confirmed' : 'Confirm order',
      detail: confirmed ? when(confirmed) : 'Pending confirmation',
      done: Boolean(confirmed),
    },
    {
      title: pickup ? 'Order ready for pickup' : 'Order ready',
      detail: ready
        ? when(ready)
        : side === 'shop'
          ? 'Mark as ready when order has been packed'
          : confirmed
            ? 'Being packed'
            : 'Once the shop has packed it',
      done: Boolean(ready),
    },
  )
  if (!pickup) {
    steps.push({
      title: order.fulfilment.rider ? 'Rider picked up' : 'Sent out for delivery',
      detail: sentOut ? when(sentOut) : 'When order is handed over to dispatch',
      done: Boolean(sentOut),
    })
  }
  steps.push({
    title: closed
      ? pickup ? 'Customer picked up' : 'Order delivered'
      : pickup
        ? side === 'shop' ? 'Customer collects' : 'You collect it'
        : `On the way to ${order.fulfilment.areaName ?? (side === 'shop' ? 'the customer' : 'you')}`,
    detail: closed
      ? when(closed)
      : pickup
        ? side === 'shop' ? 'Scan the QR on the order' : 'Show your QR at the shop'
        : 'Last mile',
    done: Boolean(closed),
  })
  return steps
}

export function OrderTimelineSection({
  order,
  side,
}: {
  order: ShopOrder | MyOrder
  side: 'shop' | 'customer'
}) {
  const steps = orderSteps(order, side)
  return (
    <OrderSection title="Timeline">
      <ol className="flex flex-col gap-3 p-4">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex gap-2">
            {index < steps.length - 1 && (
              <span
                aria-hidden
                className="absolute top-5 -bottom-3 left-2.5 border-l border-dashed border-[#9CA3AF]"
              />
            )}
            <span className="relative z-10 flex size-5 shrink-0 items-center justify-center bg-white">
              {index === 0 ? (
                <BasketIcon className="size-5 text-black/70" />
              ) : step.done ? (
                <span className="flex size-4 items-center justify-center rounded-full bg-[#24C166]">
                  <CheckIcon weight="bold" className="size-3 text-white" />
                </span>
              ) : (
                <span className="size-4 rounded-full border border-[#D0D5DD] bg-white" />
              )}
            </span>
            <div className="min-w-0 flex-1 text-[14px] leading-5 font-medium">
              <p className="text-black">{step.title}</p>
              <p className="text-black/50">{step.detail}</p>
            </div>
            {step.aside && (
              <span className={cn('text-[14px] leading-5 font-medium', step.green ? 'text-[#24C166]' : 'text-black')}>
                {step.aside}
              </span>
            )}
          </li>
        ))}
      </ol>
    </OrderSection>
  )
}
