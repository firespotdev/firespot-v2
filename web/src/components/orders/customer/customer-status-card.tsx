import { format } from 'date-fns'
import type { MyOrder } from '@/services/orders'
import { ngn } from '../shop/order-format'
import { PoliciesRow, StatusChip, StatusNote } from '../shop/order-status-card'

interface StatusCopy {
  chip: string
  body: React.ReactNode
}

const time = (value?: string) => (value ? format(new Date(value), 'h:mm a') : '')

const Lead = ({ children }: { children: React.ReactNode }) => (
  <b className="font-bold text-black">{children}</b>
)

function cancelledCopy(order: MyOrder, shop: string): StatusCopy {
  const back = `${ngn(order.total)} is on its way back to you.`
  const cause = order.cancellation?.cause
  if (cause === 'timeout') {
    return { chip: 'Cancelled · not confirmed', body: `${shop} didn’t confirm in time. ${back}` }
  }
  if (order.cancellation?.by === 'customer') {
    return { chip: 'Cancelled by you', body: `You cancelled before the shop confirmed. ${back}` }
  }
  const reason = order.cancellation?.reason
  return {
    chip: 'Cancelled by the shop',
    body: `${shop} cancelled${reason ? ` because ${reason}` : ''}. ${back}`,
  }
}

/** What's happening with the order, told to the customer. */
export function customerStatusCopy(order: MyOrder): StatusCopy {
  const shop = order.shop.name ?? 'The shop'
  const pickup = order.fulfilment.mode === 'pickup'
  switch (order.status) {
    case 'new': {
      const by = order.confirmDeadline
        ? format(new Date(order.confirmDeadline), "h:mm a 'on' MMM d")
        : 'soon'
      return {
        chip: 'Waiting for the shop',
        body: (
          <>
            <Lead>{shop} has until {by} to confirm.</Lead> If they don’t, you’ll get a full
            refund.
          </>
        ),
      }
    }
    case 'preparing':
      return {
        chip: 'Preparing',
        body: `${shop} confirmed your order and is getting it ready. We’ll tell you when it’s ${pickup ? 'ready for pickup' : 'on the way'}.`,
      }
    case 'ready':
      return pickup
        ? {
            chip: 'Ready for pickup',
            body: (
              <>
                <Lead>Your order is ready at {order.fulfilment.spotName ?? 'the shop'}.</Lead>{' '}
                Show your QR when you collect it.
              </>
            ),
          }
        : {
            chip: 'Packed',
            body: `${shop} has packed your order. We’ll tell you when it’s on the way.`,
          }
    case 'on_the_way': {
      const rider = order.fulfilment.rider?.name
      return {
        chip: 'On the way',
        body: (
          <>
            <Lead>
              {rider ? `${rider} is on the way with your order.` : 'Your order is on the way.'}
            </Lead>{' '}
            Show your QR at the door.
          </>
        ),
      }
    }
    case 'completed': {
      const at = time(order.completedAt)
      return {
        chip: `${pickup ? 'Collected' : 'Delivered'} · ${at}`,
        body: (
          <>
            <Lead>
              {pickup ? 'Collected' : 'Delivered'} at {at}.
            </Lead>{' '}
            Something wrong? Contact the shop within 48 hours.
          </>
        ),
      }
    }
    case 'cancelled':
      return cancelledCopy(order, shop)
    default:
      return { chip: 'Order', body: '' }
  }
}

export function CustomerStatusCard({ order }: { order: MyOrder }) {
  const copy = customerStatusCopy(order)
  return (
    <div className="flex flex-col gap-2">
      <StatusChip>{copy.chip}</StatusChip>
      <StatusNote>{copy.body}</StatusNote>
      <PoliciesRow
        href={`/business?businessId=${encodeURIComponent(order.shop.id)}`}
        label="The shop’s policies apply to this order."
      />
    </div>
  )
}
