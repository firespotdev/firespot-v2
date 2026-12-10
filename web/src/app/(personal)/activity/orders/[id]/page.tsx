'use client'

import { useEffect, useRef } from 'react'
import { useParams } from 'next/navigation'
import { LoaderCircle, TagFooter } from '@/components/ui'
import { OrderDetailTopBar } from '@/components/orders/shop/order-detail-top-bar'
import { CustomerOrderFooter } from '@/components/orders/customer/customer-order-footer'
import {
  CustomerFulfilmentSection,
  CustomerMoneySection,
  OrderPinSection,
  OrderShopSection,
} from '@/components/orders/customer/customer-order-sections'
import { CustomerStatusCard } from '@/components/orders/customer/customer-status-card'
import { OrderStepper } from '@/components/orders/shop/order-stepper'
import { OrderTimelineSection } from '@/components/orders/shop/order-timeline-section'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useDrawerStore } from '@/services/drawer'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { useMyOrder } from '@/services/orders'

export default function MyOrderPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack('/activity')
  const { data: order, isPending, isError, refetch } = useMyOrder(id)
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const shownChange = useRef<string | null>(null)

  // A change from the shop waits for an answer: show it once per change.
  const changeKey = order?.changePending ? (order.changeRequest?.deadline ?? null) : null
  useEffect(() => {
    if (!order || !changeKey || shownChange.current === changeKey) return
    shownChange.current = changeKey
    openDrawer({ type: 'my-order-change', props: { order } })
  }, [changeKey, order, openDrawer])

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  if (isError || !order) {
    return (
      <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
        <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
          <OrderDetailTopBar onBack={back} showMore={false} />
          <OrderLoadError
            emoji="📦"
            title="Couldn’t open this order"
            details="It may have been removed, or your connection dropped."
            onRetry={() => void refetch()}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrderDetailTopBar
          onBack={back}
          onMore={() => openDrawer({ type: 'my-order-options', props: { order } })}
        />
        <main className="flex flex-col gap-6 px-4 pt-4">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            Order {order.number}
          </h1>
          <OrderStepper status={order.status} />
          <CustomerStatusCard order={order} />
          <OrderPinSection order={order} />
          <CustomerMoneySection order={order} />
          <OrderShopSection order={order} />
          <CustomerFulfilmentSection order={order} />
          <OrderTimelineSection order={order} side="customer" />
        </main>
        <TagFooter className="pt-6 pb-8" />
        <CustomerOrderFooter order={order} />
      </div>
    </div>
  )
}
