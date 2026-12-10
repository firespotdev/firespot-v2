import Link from 'next/link'
import { FlagPennantIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { ShopOrder } from '@/services/orders'
import { ngn, timeLeft } from './order-format'
import { format } from 'date-fns'

interface StatusCopy {
  chip: string
  body: React.ReactNode
}

const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'The customer'

function cancelledBody(order: ShopOrder, who: string, at: string): string {
  const refund = ngn(order.total)
  const reason = order.cancellation?.reason
  if (order.cancellation?.cause === 'timeout') {
    return `You didn’t confirm in time. This order was cancelled at ${at} and ${who} was refunded ${refund} automatically.`
  }
  if (order.cancellation?.by === 'seller') {
    return `You cancelled this order at ${at}${reason ? ` because ${reason}` : ''}. ${who} was refunded ${refund} and told why.`
  }
  return `${who} cancelled this order at ${at} and was refunded ${refund}.`
}

/** The chip and the one card that says what's happening and what to do. */
export function statusCopy(order: ShopOrder, now = new Date()): StatusCopy {
  const who = firstName(order.customer.name)
  const pickup = order.fulfilment.mode === 'pickup'
  const time = (value?: string) => (value ? format(new Date(value), 'h:mm a') : '')
  switch (order.status) {
    case 'new': {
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
          ? `${rider} has picked up the order. ${who} has been told it’s on the way. Scan the QR on their order at the door, or enter the PIN they give you, to close it.`
          : `You’re delivering this order yourself. ${who} has been told it’s on the way. Scan the QR on their order at the door to close it.`,
      }
    }
    case 'completed':
      return {
        chip: `${pickup ? 'Collected' : 'Delivered'} · ${time(order.completedAt)}`,
        body: (
          <>
            <b className="font-bold text-black">
              {pickup ? 'Handed over' : 'Delivered'} at {time(order.completedAt)}.
            </b>{' '}
            Saved to your Sales and {who}’s receipts. {ngn(order.payout.net)} reaches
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
              : 'Cancelled',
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
