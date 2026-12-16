'use client'

import { useRouter } from '@bprogress/next/app'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'
import { useSale } from '@/services/sales/hooks'
import { orderErrorMessage } from './order-errors'
import { refundableLeft } from './order-refunds'
import { canReplyToDispute } from './order-dispute-copy'

type Tone = 'green' | 'blue' | 'black' | 'grey'
type Step = { label: string; run: () => void; tone: Tone }

const TONES: Record<Tone, string> = {
  green: 'bg-[#24C166] text-white hover:bg-[#24C166]/90',
  blue: 'bg-[#0075FF] text-white hover:bg-[#0075FF]/90',
  black: 'bg-black text-white hover:bg-black/90',
  grey: 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]',
}

/** The order's buttons for its state, on the white bar at the bottom. */
export function OrderDetailFooter({ order }: { order: ShopOrder }) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: sale } = useSale(order.status === 'completed' ? order.saleId : undefined)
  const action = useShopOrderAction((call: (id: string) => Promise<ShopOrder>) => call(order.id))
  const call = (fn: (id: string) => Promise<ShopOrder>, done: string) =>
    action.mutate(fn, {
      onSuccess: () => showNotificationToast({ message: done }),
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })
  const handOver = () => router.push(`/orders/${order.id}/hand-over`)

  const steps = ((): Step[] => {
    const pickup = order.fulfilment.mode === 'pickup'
    switch (order.status) {
      case 'new':
        // While the customer answers a change, there is nothing to do here.
        if (order.changePending) return []
        return [
          { label: 'Cancel', tone: 'grey', run: () => openDrawer({ type: 'order-cancel', props: { order } }) },
          { label: 'Confirm', tone: 'green', run: () => call(ShopOrdersApi.confirm, 'Order confirmed') },
        ]
      case 'preparing': {
        const needsRider = !pickup && !order.fulfilment.deliveredBy
        return [
          {
            label: pickup ? 'Ready for pickup' : 'Mark as ready',
            tone: 'blue',
            run: needsRider
              ? () => openDrawer({ type: 'who-delivering', props: { order, thenReady: true } })
              : () => call(ShopOrdersApi.markReady, 'Marked as ready'),
          },
        ]
      }
      case 'ready':
        return pickup
          ? [{ label: 'Hand over', tone: 'black', run: handOver }]
          : [{ label: 'Send out for delivery', tone: 'black', run: () => call(ShopOrdersApi.sendOut, 'Sent out for delivery') }]
      case 'on_the_way':
        return order.fulfilment.deliveredBy === 'self'
          ? [{ label: 'Hand over', tone: 'green', run: handOver }]
          : []
      case 'completed': {
        const refund = () =>
          openDrawer({
            type: 'order-refund',
            props: {
              order,
              initialReason: order.dispute?.open ? order.dispute.description : undefined,
            },
          })
        const refundStep: Step[] =
          refundableLeft(order) > 0 ? [{ label: 'Refund', tone: 'grey', run: refund }] : []
        if (canReplyToDispute(order.dispute)) {
          return [
            ...refundStep,
            {
              label: 'Reply with proof',
              tone: 'black',
              run: () => openDrawer({ type: 'dispute-reply', props: { order } }),
            },
          ]
        }
        return [
          ...refundStep,
          {
            label: 'Share receipt',
            tone: 'black',
            run: () =>
              sale
                ? openDrawer({ type: 'transaction-details', props: { sale } })
                : showNotificationToast({ message: 'The receipt is still loading' }),
          },
        ]
      }
      default:
        return []
    }
  })()

  if (steps.length === 0) return null
  return (
    <div className="sticky bottom-0 z-10 mt-auto flex gap-2 bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]">
      {steps.map((step) => (
        <Button
          key={step.label}
          type="button"
          onClick={step.run}
          disabled={action.isPending}
          className={cn('h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold', TONES[step.tone])}
        >
          {action.isPending && step.tone !== 'grey' ? <Spinner /> : step.label}
        </Button>
      ))}
    </div>
  )
}
