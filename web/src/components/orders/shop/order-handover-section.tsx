'use client'

import Link from 'next/link'
import { format } from 'date-fns'
import { BarcodeIcon, CaretRightIcon } from '@phosphor-icons/react'
import type { ShopOrder } from '@/services/orders'
import { ResendRiderLink } from './handover/resend-rider-link'
import { ShareRiderLink } from './handover/share-rider-link'
import { BlueIcon, DetailRow, LINK_VALUE_CLASS, OrderSection, PILL_CLASS } from './order-card-parts'

const firstName = (name?: string) => name?.trim().split(/\s+/)[0]

/** +2348023456789 as 0802 345 6789, the way people read it out. */
const formatPhone = (phone?: string) => {
  const digits = phone?.replace(/\D/g, '') ?? ''
  const local = digits.startsWith('234') ? `0${digits.slice(3)}` : digits
  return local.length === 11
    ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`
    : (phone ?? 'your rider')
}

/** What the shop knows about the rider's link; orders sent out earlier have no answer. */
const riderLinkLine = (link: ShopOrder['riderLink'], phone: string) => {
  switch (link?.sms) {
    case 'sending':
      return `Sending handover link to ${phone}`
    case 'delivered':
      return `Handover link delivered to ${phone}`
    case 'unconfirmed':
      return 'Can’t confirm they got the link'
    case 'failed':
      return 'Handover link not delivered'
    default:
      return `Send the handover link to ${phone}`
  }
}

/** Whether the shop can close this order at the door or counter now. */
export const canHandOver = (order: ShopOrder) =>
  order.fulfilment.mode === 'pickup'
    ? order.status === 'ready'
    : order.status === 'on_the_way' && order.fulfilment.deliveredBy !== 'courier'

function howItClosed(order: ShopOrder): string {
  const handover = order.handover
  if (!handover) return ''
  const place = order.fulfilment.mode === 'pickup' ? 'at the shop' : 'at the door'
  const rider = firstName(order.fulfilment.rider?.name)
  const by = rider && order.fulfilment.mode !== 'pickup' ? ` by ${rider}` : ''
  switch (handover.method) {
    case 'qr':
      return `QR scanned${by} ${place}`
    case 'pin':
      return `PIN entered${by} ${place}`
    case 'no_pin':
      return handover.noPin
        ? `Handed over without a PIN · collected by ${handover.noPin.collectorName}`
        : 'Handed over without a PIN'
    default:
      return 'Closed on its own after 24 hours, no scan'
  }
}

export function HandoverHead({ title, line, action }: { title: string; line: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 p-3">
      <BlueIcon>
        <BarcodeIcon weight="bold" />
      </BlueIcon>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5 font-bold text-black">{title}</p>
        <p className="text-[12px] leading-4 font-medium text-black/50">{line}</p>
      </div>
      {action}
    </div>
  )
}

/** Scan or PIN while the order can be handed over; how it closed after. */
export function OrderHandoverSection({ order }: { order: ShopOrder }) {
  if (order.status === 'completed' && order.handover) {
    return (
      <OrderSection title="Handover">
        <HandoverHead
          title={`Handed over at ${format(new Date(order.handover.at), 'h:mm a')}`}
          line={howItClosed(order)}
        />
      </OrderSection>
    )
  }
  if (!canHandOver(order)) return null

  const who = firstName(order.customer.name) ?? 'the customer'
  const byRider = order.fulfilment.deliveredBy === 'rider'
  const rider = firstName(order.fulfilment.rider?.name)
  const linkSms = order.riderLink?.sms
  const riderPhone = order.riderLink?.phone ?? order.fulfilment.rider?.phone
  return (
    <OrderSection title="Handover">
      {byRider && rider ? (
        <HandoverHead
          title={`${rider} scans at the door`}
          line={riderLinkLine(order.riderLink, formatPhone(riderPhone))}
          action={
            <div className="flex shrink-0 gap-2">
              {linkSms && <ResendRiderLink order={order} />}
              {linkSms !== 'sending' && linkSms !== 'delivered' && (
                <ShareRiderLink order={order} />
              )}
            </div>
          }
        />
      ) : (
        <HandoverHead
          title="Scan to hand over"
          line={`Scan the QR on ${who}’s order`}
          action={
            <Link href={`/orders/${order.id}/hand-over`} className={PILL_CLASS}>
              SCAN
            </Link>
          }
        />
      )}
      <div className="border-t border-[#F1F1F1] p-3">
        <DetailRow label={byRider ? 'Rider can’t scan?' : 'No QR?'}>
          <Link
            href={`/orders/${order.id}/hand-over/pin`}
            className={`inline-flex items-center ${LINK_VALUE_CLASS}`}
          >
            Enter the PIN <CaretRightIcon weight="bold" aria-hidden />
          </Link>
        </DetailRow>
      </div>
    </OrderSection>
  )
}
