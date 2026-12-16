'use client'

import Image from 'next/image'
import Link from 'next/link'
import { format } from 'date-fns'
import { BarcodeIcon, CaretRightIcon, TruckIcon } from '@phosphor-icons/react'
import { TagFooter } from '@/components/ui'
import type { RiderShop, RiderView } from '@/services/orders'
import {
  BlueIcon,
  DetailRow,
  LINK_VALUE_CLASS,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from '../shop/order-card-parts'
import { itemsLabel } from '../shop/order-format'
import { mapLink } from '../shop/order-fulfilment-section'
import { PersonRow } from '../shop/order-sections'
import { StatusChip, StatusNote } from '../shop/order-status-card'

const firstName = (name?: string) => name?.trim().split(/\s+/)[0]

/** A WhatsApp chat with this number: riders have no Firespot account to chat in. */
const whatsApp = (phone?: string) =>
  phone ? `https://wa.me/${phone.replace(/\D/g, '')}` : undefined

const time = (value: string) => format(new Date(value), 'h:mm a')

function ShopRow({ shop }: { shop: RiderShop }) {
  return (
    <PersonRow
      name={shop.name ?? 'The shop'}
      line="Shop · call if there’s a problem"
      phone={shop.phone}
      chatHref={whatsApp(shop.phone)}
      photo={shop.imageUrl}
    />
  )
}

function Handover({ view, token }: { view: RiderView; token: string }) {
  const who = firstName(view.customer?.name) ?? 'the customer'
  if (view.handover) {
    return (
      <OrderSection title="Handover">
        <div className="flex items-center gap-2 p-3">
          <BlueIcon>
            <BarcodeIcon weight="bold" />
          </BlueIcon>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] leading-5 font-bold text-black">
              Handed over at {time(view.handover.at)}
            </p>
            <p className="text-[12px] leading-4 font-medium text-black/50">
              {view.handover.method === 'qr' ? 'QR scanned at the door' : 'PIN entered at the door'}
            </p>
          </div>
        </div>
      </OrderSection>
    )
  }
  return (
    <OrderSection title="Handover">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <BarcodeIcon weight="bold" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">Scan to hand over</p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            Scan the QR on {who}’s order
          </p>
        </div>
        <Link href={`/rider/${token}/scan`} className={PILL_CLASS}>
          SCAN
        </Link>
      </div>
      <div className="border-t border-[#F1F1F1] p-3">
        <DetailRow label="No QR?">
          <Link href={`/rider/${token}/pin`} className={`inline-flex items-center ${LINK_VALUE_CLASS}`}>
            Enter the PIN <CaretRightIcon weight="bold" aria-hidden />
          </Link>
        </DetailRow>
      </div>
    </OrderSection>
  )
}

function OrderRow({ view }: { view: RiderView }) {
  return (
    <OrderSection title="Order details">
      <div className="flex items-center gap-2 p-3">
        <div className="relative size-9 shrink-0 overflow-hidden rounded-md bg-[#F1F1F1]">
          {view.imageUrl && (
            <Image src={view.imageUrl} alt="" fill sizes="36px" className="object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-4.5 font-bold text-[#111827]">ORDER {view.number}</p>
          <p className="text-[12px] leading-4 font-medium text-[#6B7280]">
            {itemsLabel(view.itemCount ?? 0)} . packed and sealed
          </p>
        </div>
      </div>
    </OrderSection>
  )
}

function Fulfilment({ view }: { view: RiderView }) {
  return (
    <OrderSection title="Fulfilment" bare>
      <OrderCard>
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <TruckIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">Delivering to</p>
          <p className="text-[12px] leading-4 font-medium text-black/50">{view.address}</p>
        </div>
        {view.address && (
          <a href={mapLink(view.address)} target="_blank" rel="noreferrer" className={PILL_CLASS}>
            VIEW
          </a>
        )}
      </div>
      </OrderCard>
      <OrderCard>
        <ShopRow shop={view.shop} />
      </OrderCard>
    </OrderSection>
  )
}

function statusFor(view: RiderView): { chip: string; note: React.ReactNode } {
  const shop = view.shop.name ?? 'the shop'
  const customer = view.customer?.name ?? 'the customer'
  if (view.state === 'ended') {
    return {
      chip: 'This link has ended',
      note: (
        <>
          <b className="font-bold text-[#111827]">This delivery is closed.</b> The order was
          completed or cancelled, so there is nothing left to hand over. Call the shop if you
          still have the package.
        </>
      ),
    }
  }
  if (view.state === 'handed_over' && view.handover) {
    return {
      chip: `Handed over · ${time(view.handover.at)}`,
      note: (
        <>
          <b className="font-bold text-[#111827]">Handed over at {time(view.handover.at)}.</b>{' '}
          The shop and {firstName(customer)} have been told. You can close this page.
        </>
      ),
    }
  }
  return {
    chip: `Delivery for ${shop}`,
    note: (
      <>
        <b className="font-bold text-[#111827]">Deliver this order to {customer}.</b> Scan the QR
        on their order at the door to hand it over. If it won’t scan, ask for their 4-digit PIN.
      </>
    ),
  }
}

/** The rider's one page: no back arrow, no menu, no prices. */
export function RiderLinkView({ view, token }: { view: RiderView; token: string }) {
  const status = statusFor(view)
  const delivering = view.state === 'delivery'
  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <main className="flex flex-col gap-6 px-4 pt-12">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            Order {view.number}
          </h1>
          <div className="flex flex-col gap-2">
            <StatusChip>{status.chip}</StatusChip>
            <StatusNote>{status.note}</StatusNote>
          </div>
          {view.state === 'ended' ? (
            <OrderSection title="Fulfilment">
              <ShopRow shop={view.shop} />
            </OrderSection>
          ) : (
            <>
              <Handover view={view} token={token} />
              <OrderRow view={view} />
              <OrderSection title="Customer">
                <PersonRow
                  name={view.customer?.name ?? 'Customer'}
                  line="Customer"
                  phone={view.customer?.phone}
                  chatHref={whatsApp(view.customer?.phone)}
                />
              </OrderSection>
              <Fulfilment view={view} />
            </>
          )}
        </main>
        <TagFooter className="pt-6 pb-8" />
        {delivering && (
          <div className="sticky bottom-0 z-10 mt-auto bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]">
            <Link
              href={`/rider/${token}/scan`}
              className="flex h-12 items-center justify-center rounded-full bg-[#24C166] text-[16px] font-bold text-white hover:bg-[#24C166]/90"
            >
              Hand over
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
