'use client'

import Link from 'next/link'
import {
  CalendarBlankIcon,
  CaretRightIcon,
  MoneyIcon,
  StorefrontIcon,
} from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import {
  BlueIcon,
  DetailRow,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from '@/components/orders/shop/order-card-parts'
import { mapLink } from '@/components/orders/shop/order-fulfilment-section'
import { OrderThumb } from '@/components/orders/shop/order-list-card'
import { PersonRow, useOpenOrderItems } from '@/components/orders/shop/order-sections'
import {
  PoliciesRow,
  StatusChip,
  StatusNote,
} from '@/components/orders/shop/order-status-card'
import { TimelineList } from '@/components/orders/shop/order-timeline-section'
import { useDrawerStore } from '@/services/drawer'
import {
  formatDuration,
  formatSlotTime,
  type Booking,
  type ShopBooking,
} from '@/services/bookings'
import {
  depositBack,
  depositKept,
  depositLabel,
  isClosed,
  money,
  paidBy,
  serviceCount,
  shortDay,
  timeRange,
} from '../booking-format'
import { bookingSteps } from './booking-steps'
import { QuoteCharges, isOpenQuote } from './quote-sections'
import { firstName, refundLine, shopStatusCopy, totalMinutes } from './booking-copy'

export function ShopBookingStatusCard({ booking }: { booking: ShopBooking }) {
  const copy = shopStatusCopy(booking)
  return (
    <div className="flex flex-col gap-2">
      <StatusChip>{copy.chip}</StatusChip>
      {copy.body && <StatusNote>{copy.body}</StatusNote>}
      <PoliciesRow
        href="/settings/policies"
        label="Your policies apply to this booking."
      />
    </div>
  )
}

/** The calendar on the booking's day, in Lagos time as the API stores days. */
const calendarDayHref = (at: string) =>
  `/bookings/calendar?date=${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date(at))}`

/** Your calendar · Free at that time, while the shop still has to answer. */
export function ShopBookingCalendarSection({ booking }: { booking: ShopBooking }) {
  if (!booking.calendar) return null
  const { clashes } = booking.calendar
  const range = `${formatSlotTime(booking.startsAt)} — ${formatSlotTime(booking.endsAt)}`
  return (
    <OrderSection title="Your calendar">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <CalendarBlankIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            {clashes === 0
              ? 'Free at that time'
              : `${clashes} other booking${clashes === 1 ? '' : 's'} then`}
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            {clashes === 0
              ? `Nothing else is booked ${range}`
              : `Check you have room ${range}`}
          </p>
        </div>
        <Link href={calendarDayHref(booking.startsAt)} className={PILL_CLASS}>
          VIEW
        </Link>
      </div>
    </OrderSection>
  )
}

/** The deposit going back, once a request closes. */
export function ShopBookingRefundSection({ booking }: { booking: ShopBooking }) {
  const back = depositBack(booking)
  if (!back) return <ShopBookingKeptSection booking={booking} />
  const byShop = booking.depositRefund?.by === 'shop'
  return (
    <OrderSection title="Refund">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <MoneyIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            {money(back.amount)} refunded
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            {refundLine(back.status)}
            {byShop && back.at ? ` · ${formatSlotTime(back.at)}` : ''}
          </p>
        </div>
      </div>
    </OrderSection>
  )
}

/** Booking details / Cancelled late: the deposit the shop keeps, and why. */
function ShopBookingKeptSection({ booking }: { booking: ShopBooking }) {
  if (booking.status !== 'cancelled' || !depositKept(booking)) return null
  if (!booking.depositPaidAt || booking.deposit <= 0) return null
  const hours = booking.merchant.freeCancelHours
  return (
    <OrderSection title="Deposit">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <MoneyIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            Kept · {money(booking.deposit)}
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            {hours ? `Cancelled inside your ${hours}-hour window` : 'Cancelled late'}
          </p>
        </div>
        <Link href="/settings/policies" className={PILL_CLASS}>
          POLICY
        </Link>
      </div>
    </OrderSection>
  )
}

/** Booking details / Reschedule request: the time the customer asked for. */
export function ShopBookingTimeChangeSection({ booking }: { booking: ShopBooking }) {
  const asked = booking.timeChange
  if (booking.status !== 'confirmed' || !asked) return null
  return (
    <OrderSection title="Requested time">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <CalendarBlankIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            {shortDay(asked.startsAt)} · {formatSlotTime(asked.startsAt)} — {formatSlotTime(asked.endsAt)}
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">Free on your calendar</p>
        </div>
        <Link href={calendarDayHref(asked.startsAt)} className={PILL_CLASS}>
          VIEW
        </Link>
      </div>
    </OrderSection>
  )
}

/** BOOKING #BK3F · 2 services · 5 hrs, opening the services. */
export function BookingServicesRow({ booking }: { booking: Booking }) {
  const openItems = useOpenOrderItems()
  const open = () =>
    openItems(
      booking.services.map((service) => ({
        productId: service.id,
        name: service.name,
        imageUrl: service.imageUrl,
        unitPrice: service.price,
        quantity: 1,
        lineTotal: service.price,
      })),
    )
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={open}
      className="flex h-15 w-full items-center gap-2 rounded-none border-b border-[#F1F1F1] p-3 text-left hover:bg-white"
    >
      <OrderThumb src={booking.services[0]?.imageUrl} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] leading-4.5 font-bold text-[#111827] uppercase">
          Booking #{booking.number}
        </span>
        <span className="text-[12px] leading-4 font-medium text-[#6B7280]">
          {serviceCount(booking.services.length)} · {formatDuration(totalMinutes(booking))}
        </span>
      </span>
      <CaretRightIcon weight="bold" className="size-4 text-[#BDBDBD]" aria-hidden />
    </Button>
  )
}

/** Total, deposit and balance: the top of both money cards. */
export function BookingCharges({ booking }: { booking: Booking }) {
  if (booking.status === 'asked') {
    return (
      <>
        <DetailRow label="Price">Quote needed</DetailRow>
        <DetailRow label="Deposit">—</DetailRow>
        <DetailRow label="Balance at appointment">—</DetailRow>
      </>
    )
  }
  return (
    <>
      <DetailRow label="Total">{money(booking.total)}</DetailRow>
      <DetailRow label={depositLabel(booking)}>{money(booking.deposit)}</DetailRow>
      <DetailRow
        label={isClosed(booking) ? 'Balance · no longer due' : 'Balance at appointment'}
      >
        {money(booking.balance)}
      </DetailRow>
    </>
  )
}

export function ShopBookingMoneySection({ booking }: { booking: ShopBooking }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const openFees = () => openDrawer({ type: 'booking-fees', props: { booking } })
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const paidRow = paidLine(booking, paid)
  return (
    <OrderSection title="Booking details">
      <BookingServicesRow booking={booking} />
      <div className="flex flex-col gap-3 px-3 pt-3 pb-5">
        {isOpenQuote(booking) ? (
          <QuoteCharges booking={booking} />
        ) : (
          <BookingCharges booking={booking} />
        )}
        <div className="h-px bg-[#F1F1F1]" />
        <div className="flex flex-col gap-2">
          {paidRow && (
            <Button
              type="button"
              variant="ghost"
              onClick={openFees}
              className="flex h-6 justify-between px-0 py-0.5 text-[14px] leading-4.5 font-bold text-[#111827] hover:bg-transparent"
            >
              <span>{paidRow.label}</span>
              <span className="flex items-center gap-0.5">
                <span className="underline underline-offset-2">{money(paidRow.amount)}</span>
                <CaretRightIcon weight="bold" className="size-4" aria-hidden />
              </span>
            </Button>
          )}
          <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#24C166]">
            <span>You’ll get</span>
            <span>
              {booking.status === 'asked'
                ? '—'
                : booking.payout > 0
                  ? `+ ${money(booking.payout)}`
                  : money(0)}
            </span>
          </div>
        </div>
        <div className="h-px bg-[#F1F1F1]" />
        <Button
          type="button"
          variant="link"
          onClick={openFees}
          className="h-3.5 p-0 text-[11px] leading-3.5 font-medium text-[#9CA3AF] underline"
        >
          Learn about deposits and fees
        </Button>
      </div>
    </OrderSection>
  )
}

/** "Deposit · card", "Paid so far" or "Paid in full", and how much. */
function paidLine(
  booking: ShopBooking,
  depositPaid: boolean,
): { label: string; amount: number } | null {
  const deposit = depositPaid ? booking.deposit : 0
  if (booking.balancePaid > 0) {
    return {
      label: booking.balanceDue === 0 ? 'Paid in full' : 'Paid so far',
      amount: deposit + booking.balancePaid,
    }
  }
  if (!depositPaid) return null
  const back = depositBack(booking)
  return {
    label: `${back ? 'Refunded' : 'Deposit'} · ${paidBy(booking.paymentChannel)}`,
    amount: back?.amount ?? booking.deposit,
  }
}

/** "Booked 2 times · 1 no-show", or a first booking. */
const bookedLine = ({ bookings, noShows }: ShopBooking['customer']) => {
  const missed = noShows > 0 ? `${noShows} no-show${noShows === 1 ? '' : 's'}` : null
  const booked =
    bookings > 0 ? `Booked ${bookings} time${bookings === 1 ? '' : 's'}` : null
  return [booked, missed].filter(Boolean).join(' · ') || 'New customer'
}

export function ShopBookingCustomerSection({ booking }: { booking: ShopBooking }) {
  const { customer } = booking
  return (
    <OrderSection title="Customer">
      <PersonRow
        name={customer.name ?? customer.phone}
        line={bookedLine(customer)}
        phone={customer.phone}
        chatHref="/messages"
      />
    </OrderSection>
  )
}

/** Where · In studio · Lekki Phase 1, with MAP. */
export function BookingWhereRow({ booking }: { booking: Booking }) {
  const { area, address } = booking.merchant
  return (
    <div className="flex items-center gap-2 p-3">
      <BlueIcon>
        <StorefrontIcon weight="fill" />
      </BlueIcon>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5 font-bold text-black">Where</p>
        <p className="text-[12px] leading-4 font-medium text-black/50">
          In studio{area ? ` · ${area}` : ''}
        </p>
      </div>
      {address && (
        <a href={mapLink(address)} target="_blank" rel="noreferrer" className={PILL_CLASS}>
          MAP
        </a>
      )}
    </div>
  )
}

export function ShopBookingAppointmentSection({
  booking,
}: {
  booking: ShopBooking
}) {
  return (
    <OrderSection title="Appointment" bare>
      <OrderCard>
        <BookingWhereRow booking={booking} />
        <div className="flex flex-col gap-3 border-t border-[#F1F1F1] p-3">
          <DetailRow label="Date">{timeRange(booking)}</DetailRow>
          {booking.requestedStartsAt && (
            <DetailRow label="Asked for">
              {shortDay(booking.requestedStartsAt)} · {formatSlotTime(booking.requestedStartsAt)}
            </DetailRow>
          )}
          <DetailRow label="Attended by">{booking.staffName ?? 'Anyone free'}</DetailRow>
        </div>
      </OrderCard>
    </OrderSection>
  )
}

export function ShopBookingTimelineSection({ booking }: { booking: ShopBooking }) {
  return (
    <OrderSection title="Timeline">
      <TimelineList
        steps={bookingSteps(booking, 'shop', firstName(booking.customer.name))}
      />
    </OrderSection>
  )
}
