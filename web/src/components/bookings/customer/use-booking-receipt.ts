'use client'

import { useCallback } from 'react'
import { useDrawerStore } from '@/services/drawer'
import { useUserProfile } from '@/services/users'
import type { Booking } from '@/services/bookings'
import { serviceCount } from '../booking-format'

/** "deposit and balance", "balance" or "deposit": what the receipt covers. */
function covers(booking: Booking): string {
  const deposit = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const balance = booking.balancePaid > 0
  if (deposit && balance) return 'deposit and balance'
  return balance ? 'balance' : 'deposit'
}

/** Opens the receipt for everything paid on a booking. */
export function useBookingReceipt() {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: profile } = useUserProfile()
  return useCallback(
    (booking: Booking) =>
      openDrawer({
        type: 'receipt',
        props: {
          amount: (booking.depositPaidAt ? booking.deposit : 0) + booking.balancePaid,
          paidBy: profile?.fullName ?? 'You',
          paidTo: booking.merchant.name ?? 'The shop',
          referenceNumber: `Booking #${booking.number}`,
          description: `${serviceCount(booking.services.length)} · ${covers(booking)}`,
          date: booking.doneAt ?? booking.depositPaidAt ?? booking.createdAt,
        },
      }),
    [openDrawer, profile?.fullName],
  )
}
