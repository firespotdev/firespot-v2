'use client'

import {
  CalendarDotsIcon,
  DownloadSimpleIcon,
  ExportIcon,
  MapPinIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import { mapLink } from '@/components/orders/shop/order-fulfilment-section'
import { OptionsSheet, type SheetOption } from '@/components/orders/shop/drawers/options-sheet'
import { useSwapDrawer } from '@/components/orders/use-swap-drawer'
import type { Booking } from '@/services/bookings'
import { bookingPaid, useBookingReceipt } from './use-booking-receipt'

interface Props {
  booking: Booking
  closeDrawer: () => void
}

/** The customer's "…" menu on a booking, with what its state allows. */
export function MyBookingOptionsDrawer({ booking, closeDrawer }: Props) {
  const swapDrawer = useSwapDrawer()
  const receipt = useBookingReceipt()
  const confirmed = booking.status === 'confirmed'
  const address = booking.merchant.address
  const paid = bookingPaid(booking) > 0
  const when = <T,>(ok: boolean, option: T): T[] => (ok ? [option] : [])

  const plans: SheetOption[] = [
    ...when(confirmed, {
      icon: <CalendarDotsIcon />,
      label: 'Change the time',
      onSelect: () => swapDrawer({ type: 'booking-change-time', props: { booking } }),
    }),
    ...when(Boolean(address), {
      icon: <MapPinIcon />,
      label: 'Get directions',
      onSelect: () => {
        closeDrawer()
        if (address) window.open(mapLink(address), '_blank', 'noreferrer')
      },
    }),
  ]
  const after: SheetOption[] = [
    ...when(paid, {
      icon: <ExportIcon />,
      label: 'Share receipt',
      onSelect: () => void receipt.share(booking),
    }),
    ...when(paid, {
      icon: <DownloadSimpleIcon />,
      label: 'Download receipt',
      onSelect: () => {
        closeDrawer()
        receipt.download(booking)
      },
    }),
    ...when(confirmed, {
      icon: <XCircleIcon weight="fill" />,
      label: 'Cancel booking',
      onSelect: () => swapDrawer({ type: 'booking-my-cancel', props: { booking } }),
    }),
  ]
  return <OptionsSheet closeDrawer={closeDrawer} groups={[plans, after]} />
}
