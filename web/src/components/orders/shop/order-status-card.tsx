import Link from 'next/link'
import { FlagPennantIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { SellerCancelReason, ShopOrder } from '@/services/orders'
import { refundedTotal, shopTakeHome } from './order-refunds'
import { ngn, timeLeft } from './order-format'
import { disputeCopy } from './order-dispute-copy'
import { format } from 'date-fns'

interface StatusCopy {
  chip: string
  body: React.ReactNode
}

const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'The customer'

/** "because you can’t fulfil today", from the seller's side. */
const SELLER_BECAUSE: Record<SellerCancelReason, string> = {
  out_of_stock: 'because you’re out of stock',
  cant_fulfil_today: 'because you can’t fulfil today',
  zone_not_covered: 'because the delivery zone isn’t covered',
  details_unclear: 'because the order details were unclear',
  other: '',
}

function cancelledBody(order: ShopOrder, who: string, at: string): string {
  const refund = ngn(refundedTotal(order))
  const cancellation = order.cancellation
  switch (cancellation?.cause) {
    case 'timeout':
      return `You didn’t confirm in time. This order was cancelled at ${at} and ${who} was refunded ${refund} automatically. Missed orders count against your shop. The first in 30 days doesn’t.`
    case 'seller_cancel': {
      const because = cancellation.reason ? SELLER_BECAUSE[cancellation.reason] : ''
      const strike = cancellation.countsAgainstShop
        ? 'It counts against your shop, because it isn’t your first in 30 days.'
        : 'It’s your first cancellation in 30 days, so it doesn’t count against your shop.'
      return `You cancelled this order at ${at}${because ? ` ${because}` : ''}. ${who} was refunded ${refund} and told why. ${strike}`
    }
    case 'change_rejected':
      return `${who} didn’t accept your change, so the order was cancelled at ${at} and ${refund} refunded. It doesn’t count against your shop.`
    default:
      return `${who} cancelled before you confirmed and was refunded ${refund}. It doesn’t count against your shop.`
  }
}

function changeSentBody(order: ShopOrder, who: string): string {
  const change = order.changeRequest
  if (!change) return ''
  const changed = change.lines.filter((line) => line.to < line.from).length
  const by = format(new Date(change.deadline), 'h:mm a')
  return `Waiting for ${who} to agree. You changed ${changed === 1 ? '1 item' : `${changed} items`}, so the new total is ${ngn(change.total)}. ${who} has until ${by} to answer. If not, the change applies and ${who} gets ${ngn(change.refund)} back.`
}

/** The chip and the one card that says what's happening and what to do. */
export function statusCopy(order: ShopOrder, now = new Date()): StatusCopy {
  const who = firstName(order.customer.name)
  const pickup = order.fulfilment.mode === 'pickup'
  const time = (value?: string) => (value ? format(new Date(value), 'h:mm a') : '')
  switch (order.status) {
    case 'new': {
      if (order.changePending) {
        return { chip: `Waiting for ${who}`, body: changeSentBody(order, who) }
      }
      const left = timeLeft(order.confirmDeadline, now)
      const by = order.confirmDeadline
        ? format(new Date(order.confirmDeadline), "h:mm a 'on' MMM d")
        : 'the deadline'
      return {
        chip: left ? `Confirm in ${left}` : 'Confirm now',
        body: (
          <>
            <b className="font-bold text-black">{who} has paid and is waiting.</b> Check
            that you have everything in stock and then confirm. If you don’t
            confirm by {by}, the order would be cancelled and {who} would be
            refunded.
          </>
        ),
      }
    }
    case 'preparing':
      return {
        chip: 'Preparing',
        body: `Pack the order. We’ll notify ${who} when you mark it ready for ${pickup ? 'pickup' : 'delivery'}.`,
      }
    case 'ready': {
      if (pickup) {
        return {
          chip: 'Ready for pickup',
          body: `Waiting for ${who} to collect. Scan the QR on their order when they arrive.`,
        }
      }
      const rider = order.fulfilment.rider?.name
      return {
        chip: rider ? 'Ready · waiting for the rider' : 'Ready',
        body: rider
          ? `Waiting for ${rider} to pick up. When you send it out, ${who} is told it’s on the way.`
          : `When you send it out, ${who} is told it’s on the way with your business number.`,
      }
    }
    case 'on_the_way': {
      const rider = order.fulfilment.rider?.name
      return {
        chip: 'On the way',
        body: rider
          ? `${rider.split(' ')[0]} has picked up the order. ${who} has been told it’s on the way. ${rider.split(' ')[0]} scans the QR on their order at the door to close it.`
          : `You’re delivering this order yourself. ${who} has been told it’s on the way. Scan the QR on their order at the door to close it.`,
      }
    }
    case 'completed':
      return disputeCopy(order, who, now) ?? {
        chip: `${pickup ? 'Collected' : 'Delivered'} · ${time(order.completedAt)}`,
        body: (
          <>
            <b className="font-bold text-black">
              {pickup ? 'Handed over' : 'Delivered'} at {time(order.completedAt)}.
            </b>{' '}
            Saved to your Sales and {who}’s receipts. {ngn(shopTakeHome(order))} reaches
            your bank on the next working day.
          </>
        ),
      }
    case 'cancelled':
      return {
        chip:
          order.cancellation?.cause === 'timeout'
            ? 'Cancelled · not confirmed'
            : order.cancellation?.by === 'seller'
              ? 'Cancelled by you'
              : 'Cancelled by the customer',
        body: cancelledBody(order, who, time(order.cancellation?.at)),
      }
  }
}

/** The small chip over the status note: amber in every Figma state. */
export function StatusChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'w-fit rounded-md bg-[#BB8123]/10 px-1.5 py-1 text-[11px] leading-3 font-bold text-[#BB8123]',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** The grey note that says what's happening and what to do. */
export function StatusNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] px-3 py-2.5 text-[12px] leading-4 font-medium text-[#4C5563]">
      {children}
    </p>
  )
}

/** "Your policies apply to this order." with a link to them. */
export function PoliciesRow({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] px-3 py-2"
    >
      <span className="flex size-4 shrink-0 items-center justify-center rounded-[4.4px] bg-[#FF8D28]">
        <FlagPennantIcon weight="fill" className="size-2.75 text-white" />
      </span>
      <span className="min-w-0 flex-1 text-[12px] leading-3.5 font-medium tracking-[-0.1px] text-[#4C5563]">{label}</span>
      <span className="shrink-0 text-[11px] leading-3.5 font-medium text-[#4C5563] underline">
        See Shop policies
      </span>
    </Link>
  )
}

export function OrderStatusCard({ order }: { order: ShopOrder }) {
  const copy = statusCopy(order)
  return (
    <div className="flex flex-col gap-2">
      <StatusChip>{copy.chip}</StatusChip>
      <StatusNote>{copy.body}</StatusNote>
      <PoliciesRow href="/settings/policies" label="Your policies apply to this order." />
    </div>
  )
}
