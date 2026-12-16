'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useRouter } from '@bprogress/next/app'
import { Button } from '@/components/ui'
import {
  DetailRow,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from '@/components/orders/shop/order-card-parts'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import {
  useServiceCatalogue,
  type DepositRule,
  type ShopBooking,
} from '@/services/bookings'
import { useUserProfile } from '@/services/users'
import { money } from '../booking-format'

const PILL = 'h-10 flex-1 rounded-[40px] text-[14px] leading-5 font-bold'

/** A quote-first booking whose deposit isn't paid yet. */
export const isOpenQuote = (booking: ShopBooking) =>
  Boolean(booking.ask) &&
  (booking.status === 'asked' || booking.status === 'quoted')

/** "25% on accept", from the shop's deposit rule. */
function ruleLabel(rule?: DepositRule) {
  if (!rule || rule.amount <= 0) return '—'
  return rule.depositType === 'PERCENTAGE'
    ? `${rule.amount}% on accept`
    : `${money(rule.amount)} on accept`
}

/** Price, deposit and balance while the price is asked for or sent. */
export function QuoteCharges({ booking }: { booking: ShopBooking }) {
  const { data: profile } = useUserProfile()
  const catalogue = useServiceCatalogue(profile?.id)
  const asked = booking.status === 'asked'
  return (
    <>
      <DetailRow label="Price">
        {asked ? 'Quote needed' : money(booking.total)}
      </DetailRow>
      <DetailRow label="Deposit">
        {asked ? ruleLabel(catalogue.data?.deposit) : money(booking.deposit)}
      </DetailRow>
      <DetailRow label="Balance at appointment">
        {asked ? '—' : money(booking.balance)}
      </DetailRow>
    </>
  )
}

/** Reference photos: "3 photos attached · Sent with the request". */
export function ShopBookingPhotosSection({ booking }: { booking: ShopBooking }) {
  const [open, setOpen] = useState(false)
  const photos = booking.ask?.photos ?? []
  if (photos.length === 0) return null
  return (
    <OrderSection title="Reference photos">
      <OrderCard>
        <div className="flex items-center gap-3 p-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] leading-5 font-bold text-[#111827]">
              {photos.length} photo{photos.length === 1 ? '' : 's'} attached
            </span>
            <span className="block text-[12px] leading-4 font-medium text-[#6B7280]">
              Sent with the request
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen((shown) => !shown)}
            aria-expanded={open}
            className={cn(PILL_CLASS, 'h-auto w-auto hover:bg-[#E9EBED] hover:text-black')}
          >
            {open ? 'HIDE' : 'VIEW'}
          </Button>
        </div>
        {open && (
          <div className="flex gap-2 px-3 pb-3">
            {photos.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="relative size-20 overflow-hidden rounded-[8px] bg-[#F3F4F6]"
              >
                <Image src={url} alt="" fill sizes="80px" className="object-cover" />
              </a>
            ))}
          </div>
        )}
      </OrderCard>
    </OrderSection>
  )
}

/** Quotes / Request: [Decline] [Send quote]. */
export function QuoteAnswerButtons({ booking }: { booking: ShopBooking }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const router = useRouter()
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant="ghost"
        onClick={() => openDrawer({ type: 'booking-decline', props: { booking } })}
        className={cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED] hover:text-black')}
      >
        Decline
      </Button>
      <Button
        type="button"
        onClick={() =>
          openDrawer({
            type: 'booking-send-quote',
            props: {
              booking,
              onSent: () =>
                router.push(`/bookings/${encodeURIComponent(booking.id)}/quote-sent`),
            },
          })
        }
        className={cn(PILL, 'bg-black text-white hover:bg-black/90')}
      >
        Send quote
      </Button>
    </div>
  )
}
