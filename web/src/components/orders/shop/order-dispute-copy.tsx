import Link from 'next/link'
import { format, isSameDay, isTomorrow } from 'date-fns'
import type { OrderDisputeView, ShopOrder } from '@/services/orders'

/** "2:10 PM", "2:10 PM tomorrow" or "2:10 PM on Jul 30". */
export function replyByLabel(value: string, now = new Date()): string {
  const date = new Date(value)
  const time = format(date, 'h:mm a')
  if (isSameDay(date, now)) return time
  if (isTomorrow(date)) return `${time} tomorrow`
  return `${time} on ${format(date, 'MMM d')}`
}

/** The shop can still answer: open, not answered, and inside the deadline. */
export function canReplyToDispute(dispute: OrderDisputeView | null | undefined, now = new Date()) {
  return Boolean(
    dispute?.open &&
      !dispute.reply &&
      dispute.replyBy &&
      new Date(dispute.replyBy).getTime() > now.getTime(),
  )
}

const quoted = (text: string) => `“${text.trim().replace(/[.”"]+$/, '')}.”`

/**
 * The status chip and note while an order is disputed or once Firespot has
 * decided. Null when the order has no dispute worth showing.
 */
export function disputeCopy(
  order: ShopOrder,
  who: string,
  now = new Date(),
): { chip: string; body: React.ReactNode } | null {
  const dispute = order.dispute
  if (!dispute) return null

  if (dispute.open) {
    const by = dispute.replyBy ? replyByLabel(dispute.replyBy, now) : ''
    if (canReplyToDispute(dispute, now)) {
      return {
        chip: `Problem reported · reply by ${format(new Date(dispute.replyBy ?? now), 'h:mm a')}`,
        body: (
          <>
            <b className="font-bold text-black">
              {who} reported {dispute.reason.toLowerCase()}: {quoted(dispute.description)}
            </b>{' '}
            Refund the item, or reply with proof by {by}. Your payout isn’t held.
          </>
        ),
      }
    }
    return {
      chip: 'Problem reported · with Firespot',
      body: dispute.reply
        ? `You replied with proof. Firespot is reviewing both sides and decides within 48 hours of the report. Your payout isn’t held.`
        : `The time to reply has passed. Firespot is reviewing the order and decides within 48 hours of the report. You can still refund ${who}.`,
    }
  }

  if (dispute.status !== 'resolved') return null
  const forCustomer = dispute.decision === 'customer'
  return {
    chip: 'Dispute decided',
    body: (
      <>
        <b className="font-bold text-black">
          {forCustomer ? `Firespot ruled for ${who}.` : 'Firespot ruled in your favour.'}
        </b>{' '}
        {forCustomer
          ? `Refund ${who} for the problem they reported with the Refund button. `
          : 'There’s nothing more to do. '}
        <Link href={`/orders/${order.id}/dispute`} className="font-bold text-black underline">
          See decision
        </Link>
      </>
    ),
  }
}
