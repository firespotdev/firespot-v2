'use client'

import { useParams } from 'next/navigation'
import { LoaderCircle, TagFooter } from '@/components/ui'
import { OrderDetailFooter } from '@/components/orders/shop/order-detail-footer'
import { OrderDetailTopBar } from '@/components/orders/shop/order-detail-top-bar'
import { OrderFulfilmentSection } from '@/components/orders/shop/order-fulfilment-section'
import { OrderHandoverSection } from '@/components/orders/shop/order-handover-section'
import {
  OrderCustomerSection,
  OrderMoneySection,
} from '@/components/orders/shop/order-sections'
import { OrderStatusCard } from '@/components/orders/shop/order-status-card'
import { OrderStepper } from '@/components/orders/shop/order-stepper'
import { OrderTimelineSection } from '@/components/orders/shop/order-timeline-section'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useDrawerStore } from '@/services/drawer'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { useShopOrder } from '@/services/orders'

const PAGE = 'min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi'

export default function ShopOrderPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack('/orders')
  const { data: order, isPending, isError, refetch } = useShopOrder(id)
  const openDrawer = useDrawerStore((state) => state.openDrawer)

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  if (isError || !order) {
    return (
      <div className={PAGE}>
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
    <div className={PAGE}>
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrderDetailTopBar
          onBack={back}
          onMore={() => openDrawer({ type: 'shop-order-options', props: { order } })}
        />
        <main className="flex flex-col gap-6 px-4 pt-4">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            Order {order.number}
          </h1>
          <OrderStepper status={order.status} />
          <OrderStatusCard order={order} />
          <OrderHandoverSection order={order} />
          <OrderMoneySection order={order} />
          <OrderCustomerSection order={order} />
          <OrderFulfilmentSection order={order} />
          <OrderTimelineSection order={order} side="shop" />
        </main>
        <TagFooter className="pt-6 pb-8" />
        <OrderDetailFooter order={order} />
      </div>
    </div>
  )
}
