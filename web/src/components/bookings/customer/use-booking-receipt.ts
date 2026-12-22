'use client'

import { useCallback } from 'react'
import { showNotificationToast } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import { useUserProfile } from '@/services/users'
import type { Booking } from '@/services/bookings'
import { money, serviceCount } from '../booking-format'

/** "deposit and balance", "balance" or "deposit": what the receipt covers. */
function covers(booking: Booking): string {
  const deposit = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const balance = booking.balancePaid > 0
  if (deposit && balance) return 'deposit and balance'
  return balance ? 'balance' : 'deposit'
}

/** Everything paid on the booking so far. */
export const bookingPaid = (booking: Booking) =>
  (booking.depositPaidAt ? booking.deposit : 0) + booking.balancePaid

/** The receipt's lines for everything paid on a booking. */
export function bookingReceipt(booking: Booking, paidBy: string) {
  return {
    amount: bookingPaid(booking),
    paidBy,
    paidTo: booking.merchant.name ?? 'The shop',
    referenceNumber: `Booking #${booking.number}`,
    description: `${serviceCount(booking.services.length)} · ${covers(booking)}`,
    date: booking.doneAt ?? booking.depositPaidAt ?? booking.createdAt,
  }
}

/** Opens the receipt, or shares it as text, for a booking. */
export function useBookingReceipt(paidByName?: string | null) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: profile } = useUserProfile()
  const paidBy = paidByName ?? profile?.fullName ?? 'You'
  const open = useCallback(
    (booking: Booking) =>
      openDrawer({ type: 'receipt', props: bookingReceipt(booking, paidBy) }),
    [openDrawer, paidBy],
  )
  const download = useCallback(
    (booking: Booking) =>
      openDrawer({
        type: 'receipt',
        props: { ...bookingReceipt(booking, paidBy), downloadOnOpen: true },
      }),
    [openDrawer, paidBy],
  )
  const share = useCallback(
    async (booking: Booking) => {
      const receipt = bookingReceipt(booking, paidBy)
      const text = `Receipt: ${money(receipt.amount)} paid to ${receipt.paidTo} by ${paidBy}. ${receipt.referenceNumber}, ${receipt.description}.`
      if (navigator.share) {
        await navigator.share({ title: 'Firespot receipt', text }).catch(() => undefined)
        return
      }
      await navigator.clipboard.writeText(text).catch(() => undefined)
      showNotificationToast({ message: 'Receipt copied' })
    },
    [paidBy],
  )
  return Object.assign(open, { open, download, share })
}
