'use client'

import Link from 'next/link'
import { BarcodeIcon, MoneyIcon } from '@phosphor-icons/react'
import {
  BlueIcon,
  DetailRow,
  OrderCard,
  OrderSection,
  PILL_CLASS,
} from '@/components/orders/shop/order-card-parts'
import { PersonRow } from '@/components/orders/shop/order-sections'
import {
  PoliciesRow,
  StatusChip,
  StatusNote,
} from '@/components/orders/shop/order-status-card'
import { TimelineList } from '@/components/orders/shop/order-timeline-section'
import { useMessageShop } from '@/components/orders/customer/use-message-shop'
import {
  formatDuration,
  formatSlotTime,
  type Booking,
  type DeclineReason,
} from '@/services/bookings'
import {
  dayAt,
  deadlineLabel,
  depositBack,
  depositKept,
  isClosed,
  money,
  serviceCount,
  shortDay,
  timeRange,
} from '../booking-format'
import { bookingSteps } from '../shop/booking-steps'
import {
  BookingCharges,
  BookingServicesRow,
  BookingWhereRow,
} from '../shop/shop-booking-sections'
import { totalMinutes } from '../shop/booking-copy'
import { CANCEL_BECAUSE } from '../shop/cancel-reasons'

/** "because they’re fully booked that day". */
const BECAUSE: Record<DeclineReason, string> = {
  fully_booked: ' because they’re fully booked that day',
  staff_unavailable: ' because the stylist isn’t available',
  unclear: ' because the request was unclear',
  other: '',
}

/** Booking details / Cancelled by the shop: why, and the deposit going back. */
function shopCancelledLine(booking: Booking, shop: string): string {
  const because = booking.cancelReason ? CANCEL_BECAUSE[booking.cancelReason] : ''
  const back = depositBack(booking)
  const deposit = back
    ? back.status === 'processed'
      ? ` Your ${money(back.amount)} deposit is back with you in full.`
      : ` Your ${money(back.amount)} deposit is on its way back to you in full.`
    : ''
  return `${shop} cancelled your ${shortDay(booking.startsAt)} booking${because}.${deposit}`
}

/** ", less than 24 hours before", from the shop's free-cancel window. */
function lateLine(booking: Booking): string {
  const hours = booking.merchant.freeCancelHours
  return hours ? `, less than ${hours} hours before` : ''
}

/** The chip and words for where the booking stands, as the customer frames say. */
function statusCopy(booking: Booking, now = new Date()): { chip: string; body: string } {
  const shop = booking.merchant.name ?? 'The shop'
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const deposit = money(booking.deposit)
  const back = paid ? ` Your ${deposit} deposit is on its way back to you.` : ''
  const what =
    booking.services.length === 1 ? 'Your booking is' : `Your ${serviceCount(booking.services.length)} are`
  switch (booking.status) {
    case 'asked':
      return {
        chip: 'Waiting for a price',
        body: `${shop} will send you a price by ${deadlineLabel(booking.respondBy, now)}. You only pay a deposit if you accept it.`,
      }
    case 'quoted':
      return {
        chip: 'Quote ready',
        body: `${shop} quoted ${money(booking.quote?.total ?? booking.total)}. Pay the ${deposit} deposit by ${deadlineLabel(booking.answerBy, now)} to book it.`,
      }
    case 'confirmed':
      return {
        chip: 'Confirmed',
        body: `${what} confirmed for ${dayAt(booking.startsAt, now)}. You’ll get a reminder the day before and 2 hours before.`,
      }
    case 'in_progress':
      return {
        chip: 'In progress',
        body: `${shop} started your booking at ${formatSlotTime(booking.checkedInAt ?? booking.startsAt)}.${booking.balanceDue > 0 ? ` You’ll pay the ${money(booking.balanceDue)} balance when it’s done.` : ''}`,
      }
    case 'done': {
      const at = formatSlotTime(booking.doneAt ?? booking.endsAt)
      return {
        chip: `Done · ${at}`,
        body: `Done at ${at}. Something wrong? Contact the shop within 48 hours.`,
      }
    }
    case 'no_show':
      // No Figma frame for the customer's side of a no-show yet.
      return { chip: 'No-show', body: '' }
    case 'cancelled':
      return booking.closedBy === 'customer' && booking.depositKept && !booking.depositRefund
        ? {
            chip: 'Cancelled',
            body: `You cancelled at ${formatSlotTime(booking.closedAt ?? booking.startsAt)}${lateLine(booking)}. ${shop} keeps your ${deposit} deposit under their policy.`,
          }
        : booking.closedBy === 'shop'
          ? { chip: 'Cancelled', body: shopCancelledLine(booking, shop) }
          : // No Figma frame for the customer's free cancel yet.
            { chip: 'Cancelled', body: '' }
    case 'suggested':
      return {
        chip: 'New time suggested',
        body: `${shop} can’t do ${booking.requestedStartsAt ? dayAt(booking.requestedStartsAt, now) : 'the time you asked for'} and suggested ${dayAt(booking.startsAt, now)}. Answer by ${deadlineLabel(booking.answerBy, now)}, or the booking closes${paid ? ' and your deposit comes back' : ''}.`,
      }
    case 'declined':
      if (booking.ask && !paid) {
        return {
          chip: 'Declined',
          body: `${shop} couldn’t take your request${booking.declineReason ? BECAUSE[booking.declineReason] : ''}.`,
        }
      }
      return booking.closedBy === 'customer'
        ? { chip: 'Closed', body: `You turned down the new time.${back}` }
        : {
            chip: 'Declined',
            body: `${shop} couldn’t take your booking${booking.declineReason ? BECAUSE[booking.declineReason] : ''}.${back}`,
          }
    case 'unanswered':
      if (booking.ask && !paid) {
        return booking.closedBy === 'customer'
          ? {
              chip: 'Closed',
              body: 'You didn’t pay the deposit in time, so the quote closed.',
            }
          : {
              chip: 'Expired',
              body: `${shop} didn’t send a price in time, so your request expired.`,
            }
      }
      return booking.closedBy === 'customer'
        ? {
            chip: 'Closed',
            body: `You didn’t answer the new time in time, so the booking closed.${back}`,
          }
        : {
            chip: 'Expired',
            body: `${shop} didn’t answer by ${deadlineLabel(booking.respondBy ?? booking.closedAt, now)}, so your request expired.${back}`,
          }
    default:
      return {
        chip: 'Waiting for the shop',
        body: `${shop} has until ${deadlineLabel(booking.respondBy, now)} to accept, suggest another time or decline. If they don’t answer, your ${deposit} deposit comes back automatically.`,
      }
  }
}

/** The chip, what's happening, and the shop's policies. */
export function BookingStatusCard({ booking }: { booking: Booking }) {
  const copy = statusCopy(booking)
  return (
    <div className="flex flex-col gap-2">
      <StatusChip>{copy.chip}</StatusChip>
      {copy.body && <StatusNote>{copy.body}</StatusNote>}
      <PoliciesRow
        href={`/business?businessId=${encodeURIComponent(booking.merchant.id)}`}
        label="The shop’s policies apply."
      />
    </div>
  )
}

/** Booking PIN: the 4 digits, and the QR to show on arrival. */
export function BookingPinSection({ booking }: { booking: Booking }) {
  if (!booking.checkIn) return null
  return (
    <OrderSection title="Booking PIN">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <BarcodeIcon weight="bold" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">{booking.checkIn.pin}</p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            Show your QR when you arrive. Say this PIN if it won’t scan
          </p>
        </div>
        <Link href={`/activity/bookings/${booking.id}/check-in`} className={PILL_CLASS}>
          SHOW QR
        </Link>
      </div>
    </OrderSection>
  )
}

/** "₦10,000 on its way back · To your bank · 1 to 3 working days". */
export function BookingRefundSection({ booking }: { booking: Booking }) {
  const back = depositBack(booking)
  if (!back) return <BookingKeptSection booking={booking} />
  const done = back.status === 'processed'
  return (
    <OrderSection title="Refund">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <MoneyIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            {money(back.amount)} {done ? 'refunded' : 'on its way back'}
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            {done ? 'Back in your bank' : 'To your bank · 1 to 3 working days'}
          </p>
        </div>
      </div>
    </OrderSection>
  )
}

/** Booking details / Deposit kept: a late cancel keeps the deposit. */
function BookingKeptSection({ booking }: { booking: Booking }) {
  if (booking.status !== 'cancelled' || !depositKept(booking)) return null
  if (!booking.depositPaidAt || booking.deposit <= 0) return null
  return (
    <OrderSection title="Deposit">
      <div className="flex items-center gap-2 p-3">
        <BlueIcon>
          <MoneyIcon weight="fill" />
        </BlueIcon>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] leading-5 font-bold text-black">
            Kept by the shop · {money(booking.deposit)}
          </p>
          <p className="text-[12px] leading-4 font-medium text-black/50">
            Late cancellations keep the deposit
          </p>
        </div>
        <Link
          href={`/business?businessId=${encodeURIComponent(booking.merchant.id)}`}
          className={PILL_CLASS}
        >
          POLICY
        </Link>
      </div>
    </OrderSection>
  )
}

/** The services, the money and what's been paid. */
export function BookingMoneySection({ booking }: { booking: Booking }) {
  return (
    <OrderSection title="Booking details">
      <BookingServicesRow booking={booking} />
      <div className="flex flex-col gap-3 px-3 pt-3 pb-5">
        <BookingCharges booking={booking} />
        <DetailRow label="Paid so far">
          {money((booking.depositPaidAt ? booking.deposit : 0) + booking.balancePaid)}
        </DetailRow>
      </div>
    </OrderSection>
  )
}

/** The shop: name, area, and a way to message them. */
export function BookingShopSection({ booking }: { booking: Booking }) {
  const { message } = useMessageShop()
  const { merchant } = booking
  return (
    <OrderSection title="Shop">
      <PersonRow
        name={merchant.name ?? 'Shop'}
        line={merchant.area ?? 'See their shop'}
        photo={merchant.imageUrl}
        onChat={() => message(merchant.id)}
      />
    </OrderSection>
  )
}

/** Where, when and who; how long it takes once the booking has closed. */
export function BookingAppointmentSection({ booking }: { booking: Booking }) {
  return (
    <OrderSection title="Appointment" bare>
      <OrderCard>
        <BookingWhereRow booking={booking} />
        <div className="flex flex-col gap-3 border-t border-[#F1F1F1] p-3">
          <DetailRow label="Date">{timeRange(booking)}</DetailRow>
          {booking.requestedStartsAt && (
            <DetailRow label="You asked for">{dayAt(booking.requestedStartsAt)}</DetailRow>
          )}
          {isClosed(booking) ? (
            <DetailRow label="Duration">{formatDuration(totalMinutes(booking))}</DetailRow>
          ) : (
            <DetailRow label="Attended by">{booking.staffName ?? 'Anyone free'}</DetailRow>
          )}
        </div>
      </OrderCard>
    </OrderSection>
  )
}

export function BookingTimelineSection({ booking }: { booking: Booking }) {
  return (
    <OrderSection title="Timeline">
      <TimelineList steps={bookingSteps(booking, 'customer')} />
    </OrderSection>
  )
}
