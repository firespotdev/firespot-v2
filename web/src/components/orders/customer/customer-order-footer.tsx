'use client'

import Link from 'next/link'
import { Button, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { useOrderFeedbackEligibility } from '@/services/feedback'
import type { MyOrder } from '@/services/orders'
import { mapLink, mapQuery } from '../shop/order-fulfilment-section'
import { useMessageShop } from './use-message-shop'
import { useOpenReceipt } from './use-open-receipt'

const BAR =
  'sticky bottom-0 z-10 mt-auto flex gap-2 bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]'
const PILL =
  'flex h-10 flex-1 items-center justify-center rounded-[40px] text-[14px] leading-5 font-bold'
const GREY = cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')
const BLACK = cn(PILL, 'bg-black text-white hover:bg-black/90')
const GREEN = cn(PILL, 'bg-[#24C166] text-white hover:bg-[#24C166]/90')

function CompletedFooter({ order }: { order: MyOrder }) {
  const receipt = useOpenReceipt(order.saleId)
  const { data: feedback } = useOrderFeedbackEligibility(order.saleId)
  return (
    <div className={BAR}>
      <Button type="button" variant="ghost" disabled={receipt.loading} onClick={receipt.open} className={GREY}>
        View receipt
      </Button>
      {feedback?.eligible && (
        <Link href={`/activity/orders/${order.id}/feedback`} className={BLACK}>
          Rate the shop
        </Link>
      )}
    </div>
  )
}

export function CustomerOrderFooter({ order }: { order: MyOrder }) {
  const { message, isPending } = useMessageShop()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { fulfilment } = order

  if (order.status === 'completed') return <CompletedFooter order={order} />
  if (order.status === 'cancelled') return null

  if (order.status === 'ready' && fulfilment.mode === 'pickup') {
    const place = mapQuery(fulfilment) || order.shop.name || ''
    return (
      <div className={BAR}>
        <a href={mapLink(place)} target="_blank" rel="noreferrer" className={BLACK}>
          Get directions
        </a>
      </div>
    )
  }

  if (order.handoverCode) {
    return (
      <div className={BAR}>
        <Link href={`/activity/orders/${order.id}/qr`} className={GREEN}>
          Show my QR
        </Link>
      </div>
    )
  }

  if (order.status === 'new' && order.changePending) {
    return (
      <div className={BAR}>
        <Button
          type="button"
          onClick={() => openDrawer({ type: 'my-order-change', props: { order } })}
          className={BLACK}
        >
          Review the change
        </Button>
      </div>
    )
  }

  return (
    <div className={BAR}>
      {order.status === 'new' && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => openDrawer({ type: 'my-order-cancel', props: { order } })}
          className={GREY}
        >
          Cancel order
        </Button>
      )}
      <Button type="button" disabled={isPending} onClick={() => message(order.shop.id)} className={GREEN}>
        {isPending ? <Spinner /> : 'Message shop'}
      </Button>
    </div>
  )
}
