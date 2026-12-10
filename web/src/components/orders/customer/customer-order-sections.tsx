'use client'

import Link from 'next/link'
import { BarcodeIcon } from '@phosphor-icons/react'
import type { MyOrder } from '@/services/orders'
import {
  BlueIcon,
  DetailRow,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from '../shop/order-card-parts'
import { PlaceRow } from '../shop/order-fulfilment-section'
import { ngn } from '../shop/order-format'
import { OrderCharges, OrderItemsRow, PersonRow, RefundedRow } from '../shop/order-sections'
import { refundedTotal } from '../shop/order-refunds'
import { useMessageShop } from './use-message-shop'

/** The PIN, and the way to the QR, while the order can be handed over. */
export function OrderPinSection({ order }: { order: MyOrder }) {
  if (!order.handoverCode) return null
  const pickup = order.fulfilment.mode === 'pickup'
  return (
    <OrderSection title="Order PIN">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <BarcodeIcon weight="bold" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">{order.handoverCode.pin}</p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            Show your QR {pickup ? 'at the shop' : 'at the door'}. Say this PIN if it won’t scan
          </p>
        </div>
        <Link href={`/activity/orders/${order.id}/qr`} className={PILL_CLASS}>
          SHOW QR
        </Link>
      </div>
    </OrderSection>
  )
}

export function CustomerMoneySection({ order }: { order: MyOrder }) {
  const refunded = refundedTotal(order)
  return (
    <OrderSection title="Order details">
      <OrderItemsRow order={order} />
      <div className="flex flex-col gap-3 px-3 pt-3 pb-5">
        <OrderCharges order={order} />
        {order.status === 'cancelled' ? (
          <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#111827]">
            <span>Refunded</span>
            <span>{ngn(refunded)}</span>
          </div>
        ) : (
          <>
            <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#111827]">
              <span>Total paid</span>
              <span>{ngn(order.total)}</span>
            </div>
            {refunded > 0 && <RefundedRow amount={refunded} />}
          </>
        )}
      </div>
    </OrderSection>
  )
}

export function OrderShopSection({ order }: { order: MyOrder }) {
  const { message } = useMessageShop()
  const { shop } = order
  return (
    <OrderSection title="Shop">
      <PersonRow
        name={shop.name ?? 'Shop'}
        line={order.fulfilment.spotName ?? 'See their shop'}
        photo={shop.imageUrl}
        phone={shop.phone}
        onChat={() => message(shop.id)}
      />
    </OrderSection>
  )
}

const VIA: Record<string, string> = {
  self: 'The shop',
  rider: 'Dispatch rider',
  courier: 'Courier',
}

export function CustomerFulfilmentSection({ order }: { order: MyOrder }) {
  const { fulfilment } = order
  const pickup = fulfilment.mode === 'pickup'
  const rider = fulfilment.rider
  return (
    <OrderSection title="Fulfilment" bare>
      <OrderCard>
        <PlaceRow fulfilment={fulfilment} />
        {!pickup && (
          <div className="flex flex-col gap-3 border-t border-[#F1F1F1] p-3">
            <DetailRow label="Delivery via">
              {fulfilment.deliveredBy ? VIA[fulfilment.deliveredBy] : 'Not chosen yet'}
            </DetailRow>
            <DetailRow label="Tracking info">{fulfilment.trackingNote || 'None yet'}</DetailRow>
          </div>
        )}
      </OrderCard>
      {rider && (
        <OrderCard>
          <PersonRow
            name={rider.name}
            line="Dispatch rider"
            phone={rider.phone}
            chatHref={`sms:${rider.phone}`}
          />
        </OrderCard>
      )}
    </OrderSection>
  )
}

