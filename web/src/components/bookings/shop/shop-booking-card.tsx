'use client'

import Link from 'next/link'
import {
  CalendarBlankIcon,
  CalendarCheckIcon,
  CaretRightIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { nairaShort, placedLabel } from '@/components/orders/shop/order-format'
import {
  formatDuration,
  formatSlotDay,
  type ShopBooking,
} from '@/services/bookings'
import { depositBack, depositKept, money } from '../booking-format'
import { servicesLabel, totalMinutes } from './booking-copy'
import { BookingAnswerButtons } from './shop-booking-footer'

/** "19" over "NOV" in white on black, the date tile on each card. */
function DateTile({ at }: { at: string }) {
  const date = new Date(at)
  return (
    <div className="flex size-9 shrink-0 flex-col items-center justify-center rounded-md border border-[#0075FF] bg-black leading-none">
      <span className="text-[15px] font-bold text-white">
        {date.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric' })}
      </span>
      <span className="text-[8px] font-bold tracking-[0.5px] text-white uppercase">
        {date.toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos', month: 'short' })}
      </span>
    </div>
  )
}

/** "Your calendar · 4 upcoming bookings", the blue card over the list. */
export function CalendarCard({
  upcoming,
  onOpen,
}: {
  upcoming?: number
  onOpen: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onOpen}
      className="flex h-15 w-full items-center gap-3 rounded-xl bg-linear-to-r from-[#0075FF] to-[#5AA9FF] px-3 text-left text-white hover:bg-[#0075FF] hover:text-white"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/40 bg-white/15">
        <CalendarBlankIcon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] leading-5 font-bold">Your calendar</span>
        <span className="text-[12px] leading-4 font-medium text-white/80">
          {upcoming
            ? `${upcoming} upcoming booking${upcoming === 1 ? '' : 's'}`
            : 'Nothing booked yet'}
        </span>
      </span>
      <CaretRightIcon weight="bold" className="size-4" aria-hidden />
    </Button>
  )
}

function footLine(booking: ShopBooking): string {
  const base = `${formatSlotDay(booking.startsAt)} · ${formatDuration(totalMinutes(booking))}`
  const back = depositBack(booking)
  const kept = depositKept(booking)
  const deposit =
    booking.depositPaidAt && booking.deposit > 0
      ? ` · Deposit ${money(back?.amount ?? booking.deposit)} ${back ? 'refunded' : kept ? 'kept' : 'paid'}`
      : ''
  if (booking.status === 'suggested') return `${base} · New time sent`
  if (booking.status === 'asked') return `${base} · Quote needed`
  if (booking.status === 'quoted') return `${base} · Quote sent`
  return `${base}${deposit}`
}

/** A booking on the shop's list, as drawn in Figma (Bookings / Requests). */
export function ShopBookingCard({ booking }: { booking: ShopBooking }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[#F1F1F1] bg-white p-4 shadow-[0_4px_8px_0_#0000000A]">
      <Link href={`/bookings/${booking.id}`} className="flex items-center gap-2">
        <DateTile at={booking.startsAt} />
        <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="truncate text-[14px] leading-4.5 font-bold text-[#111827]">
              {booking.ask ? 'Request' : 'Booking'} #{booking.number}
            </p>
            <p className="truncate text-[12px] leading-4 font-medium text-[#6B7280]">
              {servicesLabel(booking)} · In studio
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5 pt-0.75">
            <p className="font-sofia-pro text-[15px] leading-3.75 font-medium tracking-[-0.6px] text-black">
              {booking.status === 'asked' ? 'Quote' : nairaShort(booking.total)}
            </p>
            <p className="text-[12px] leading-4 font-medium text-[#6B7280]">
              {placedLabel(booking.requestedAt)}
            </p>
          </div>
        </div>
        <CaretRightIcon weight="bold" className="size-4 shrink-0 text-[#BDBDBD]" aria-hidden />
      </Link>

      {booking.status === 'requested' && (
        <>
          <div className="h-px bg-[#F1F1F1]" />
          <BookingAnswerButtons booking={booking} />
        </>
      )}

      <div className="h-px bg-[#F1F1F1]" />
      <p className="flex items-start gap-1 text-[11px] leading-4 font-medium text-[#6B7280]">
        <CalendarCheckIcon className="size-4 shrink-0 text-[#24C166]" aria-hidden />
        {footLine(booking)}
      </p>
    </div>
  )
}
