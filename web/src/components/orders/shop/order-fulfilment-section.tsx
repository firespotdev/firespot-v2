'use client'

import { CaretRightIcon, StorefrontIcon, TruckIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import type { OrderFulfilmentView } from '@/services/orders'
import type { ShopOrder } from '@/services/orders'
import {
  BlueIcon,
  DetailRow,
  LINK_VALUE_CLASS,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from './order-card-parts'
import { deliveryPlace } from './order-format'
import { PersonRow } from './order-sections'

export const mapLink = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`

/** What maps should look for: the pickup spot's street address, or the delivery address. */
export function mapQuery(fulfilment: OrderFulfilmentView): string {
  if (fulfilment.mode === 'pickup') return fulfilment.spotAddress ?? fulfilment.spotName ?? ''
  return deliveryPlace(fulfilment)
}

const VIA: Record<string, string> = {
  self: 'I’ll deliver it myself',
  rider: 'Dispatch rider',
  courier: 'Courier',
}

/** "Delivering to 12 Broad Street" or "Pickup from Main address", with VIEW. */
export function PlaceRow({ fulfilment }: { fulfilment: OrderFulfilmentView }) {
  const pickup = fulfilment.mode === 'pickup'
  const place = pickup ? (fulfilment.spotName ?? 'Your shop') : deliveryPlace(fulfilment)
  return (
    <div className="flex items-center gap-2 p-3">
      <BlueIcon>{pickup ? <StorefrontIcon weight="fill" /> : <TruckIcon weight="fill" />}</BlueIcon>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5 font-bold text-black">
          {pickup ? 'Pickup from' : 'Delivering to'}
        </p>
        <p className="text-[12px] leading-4 font-medium text-black/50">{place}</p>
      </div>
      {mapQuery(fulfilment) && (
        <a href={mapLink(mapQuery(fulfilment))} target="_blank" rel="noreferrer" className={PILL_CLASS}>
          VIEW
        </a>
      )}
    </div>
  )
}

/** Where the order goes, who takes it, and tracking for the customer. */
export function OrderFulfilmentSection({ order }: { order: ShopOrder }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { fulfilment } = order
  const pickup = fulfilment.mode === 'pickup'
  // Delivery via stays editable until the order goes out.
  const canChoose = !pickup && ['preparing', 'ready'].includes(order.status)
  const done = ['completed', 'cancelled'].includes(order.status)
  const via = fulfilment.deliveredBy
    ? fulfilment.deliveredBy === 'self' && !canChoose
      ? 'Delivering it myself'
      : VIA[fulfilment.deliveredBy]
    : order.status === 'new'
      ? 'Not chosen yet'
      : 'Select'
  const rider = fulfilment.rider

  return (
    <OrderSection title="Fulfilment" bare>
      <OrderCard>
        <PlaceRow fulfilment={fulfilment} />
        {!pickup && (
          <div className="flex flex-col gap-3 border-t border-[#F1F1F1] p-3">
            <DetailRow label="Delivery via">
              {canChoose ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => openDrawer({ type: 'who-delivering', props: { order } })}
                  className={LINK_VALUE_CLASS}
                >
                  {via} <CaretRightIcon weight="bold" aria-hidden />
                </Button>
              ) : (
                via
              )}
            </DetailRow>
            <DetailRow label="Tracking info">
              {done ? (
                fulfilment.trackingNote || '—'
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => openDrawer({ type: 'order-tracking-note', props: { order } })}
                  className={`${LINK_VALUE_CLASS} max-w-48`}
                >
                  <span className="truncate">{fulfilment.trackingNote || 'Add details'}</span>
                  <CaretRightIcon weight="bold" className="shrink-0" aria-hidden />
                </Button>
              )}
            </DetailRow>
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
