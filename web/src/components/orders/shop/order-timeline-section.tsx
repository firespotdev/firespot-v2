import { format } from 'date-fns'
import { BasketIcon, CheckIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { MyOrder, ShopOrder } from '@/services/orders'
import { CANCEL_REASONS } from './order-change-math'
import { channelLabel, itemsLabel, ngn } from './order-format'
import { OrderSection } from './order-sections'

export interface TimelineStep {
  title: string
  detail: string
  aside?: string
  done: boolean
  green?: boolean
}

const when = (value?: string) =>
  value ? format(new Date(value), 'MMM d, yyyy . h:mm a') : ''

/** The order's path so far and the steps still ahead. */
export function orderSteps(order: ShopOrder | MyOrder, side: 'shop' | 'customer'): TimelineStep[] {
  const at = (type: string) => order.timeline.find((entry) => entry.type === type)?.at
  const pickup = order.fulfilment.mode === 'pickup'
  const paidAt = at('paid') ?? order.placedAt
  const paid = order.total + (order.changeRefund?.amount ?? 0)
  const steps: TimelineStep[] = [
    { title: 'Order received', detail: when(order.placedAt), aside: itemsLabel(order.itemCount), done: true },
    {
      title: `Paid . via ${channelLabel(order.paymentChannel)}`,
      detail: when(paidAt),
      aside: ngn(paid).replace('.00', ''),
      done: true,
      green: true,
    },
  ]
  const changedAt = at('change_accepted') ?? at('change_applied')
  if (changedAt && order.changeRequest) {
    steps.push({
      title: 'Order changed',
      detail: when(changedAt),
      aside: `- ${ngn(order.changeRequest.refund).replace('.00', '')}`,
      done: true,
    })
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
  const later = order.timeline
    .filter((entry) => entry.type === 'refunded' || entry.type.startsWith('dispute_'))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  for (const entry of later) {
    const title = afterwardsTitle(entry.type, entry.note, side)
    if (title) steps.push({ ...title, detail: when(entry.at), done: true })
  }
  if (order.status !== 'cancelled') return steps
  const stop = steps.findIndex((step) => !step.done)
  return steps.map((step, index) =>
    index === stop ? { ...step, detail: cancelLabel(order, side) } : step,
  )
}

/** Refunds and disputes after the order closed, as timeline rows. */
function afterwardsTitle(
  type: string,
  note: string | undefined,
  side: 'shop' | 'customer',
): Pick<TimelineStep, 'title' | 'aside'> | null {
  switch (type) {
    case 'refunded':
      return { title: 'Refunded', aside: note }
    case 'dispute_opened':
      return { title: 'Problem reported', aside: note }
    case 'dispute_replied':
      return { title: side === 'shop' ? 'You replied with proof' : 'Shop replied with proof' }
    case 'dispute_decided':
      return {
        title: 'Dispute decided',
        aside:
          note === 'customer'
            ? side === 'shop' ? 'For the customer' : 'For you'
            : side === 'shop' ? 'For you' : 'For the shop',
      }
    case 'dispute_closed':
      return { title: 'Dispute closed' }
    default:
      return null
  }
}

/** Where a cancelled order stopped, as the timeline puts it. */
function cancelLabel(order: ShopOrder | MyOrder, side: 'shop' | 'customer'): string {
  const cancellation = order.cancellation
  const shop = side === 'shop'
  switch (cancellation?.cause) {
    case 'timeout':
      return 'Not confirmed in time'
    case 'seller_cancel': {
      const reason = CANCEL_REASONS.find((r) => r.value === cancellation.reason)?.label
      return `Cancelled by ${shop ? 'you' : 'the shop'}${reason ? ` · ${reason}` : ''}`
    }
    case 'change_rejected':
      return shop ? 'Customer didn’t accept your change' : 'You didn’t accept the change'
    default:
      return `Cancelled by ${shop ? 'the customer' : 'you'}`
  }
}

export function OrderTimelineSection({
  order,
  side,
}: {
  order: ShopOrder | MyOrder
  side: 'shop' | 'customer'
}) {
  return (
    <OrderSection title="Timeline">
      <TimelineList steps={orderSteps(order, side)} />
    </OrderSection>
  )
}

/** Dashed steps with a tick once done; the first shows the basket. */
export function TimelineList({ steps }: { steps: TimelineStep[] }) {
  return (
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
  )
}
