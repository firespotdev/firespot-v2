'use client'

import Link from 'next/link'
import { CaretRightIcon } from '@phosphor-icons/react'
import {
  DetailRow,
  LINK_VALUE_CLASS,
  OrderSection,
  PILL_CLASS,
} from '@/components/orders/shop/order-card-parts'
import { HandoverHead } from '@/components/orders/shop/order-handover-section'
import { formatSlotTime, type ShopBooking } from '@/services/bookings'
import { CHECK_IN_HOW, isBookingDay, minutesLate } from '../booking-day-format'
import { firstName } from './booking-copy'

/** Check-in: scan or PIN on the day, how they arrived after. */
export function ShopBookingCheckInSection({ booking }: { booking: ShopBooking }) {
  if (booking.checkedInAt) {
    return (
      <OrderSection title="Check-in">
        <HandoverHead
          title={`Checked in at ${formatSlotTime(booking.checkedInAt)}`}
          line={booking.checkInMethod ? CHECK_IN_HOW[booking.checkInMethod] : ''}
        />
      </OrderSection>
    )
  }
  if (booking.status !== 'confirmed' || !isBookingDay(booking)) return null

  const who = firstName(booking.customer.name)
  const late = minutesLate(booking) > 0
  const scan = (
    <Link href={`/bookings/${booking.id}/check-in`} className={PILL_CLASS}>
      SCAN
    </Link>
  )
  return (
    <OrderSection title="Check-in">
      {late ? (
        <HandoverHead
          title="Not checked in"
          line={`Due ${formatSlotTime(booking.startsAt)}. Scan their QR if they arrive`}
          action={scan}
        />
      ) : (
        <HandoverHead
          title="Scan to check in"
          line={`Scan the QR on ${who}’s booking`}
          action={scan}
        />
      )}
      <div className="border-t border-[#F1F1F1] p-3">
        <DetailRow label="No QR?">
          <Link
            href={`/bookings/${booking.id}/check-in/pin`}
            className={`inline-flex items-center ${LINK_VALUE_CLASS}`}
          >
            Enter their PIN <CaretRightIcon weight="bold" aria-hidden />
          </Link>
        </DetailRow>
      </div>
    </OrderSection>
  )
}
