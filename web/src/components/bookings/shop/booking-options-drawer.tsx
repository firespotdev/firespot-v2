'use client'

import {
  ArrowCounterClockwiseIcon,
  CalendarDotsIcon,
  ChatCircleIcon,
  DownloadSimpleIcon,
  ExportIcon,
  UserCircleIcon,
  UserSwitchIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import { useRouter } from '@bprogress/next/app'
import {
  bookingPaid,
  useBookingReceipt,
} from '@/components/bookings/customer/use-booking-receipt'
import { OptionsSheet, type SheetOption } from '@/components/orders/shop/drawers/options-sheet'
import { useSwapDrawer } from '@/components/orders/use-swap-drawer'
import type { ShopBooking } from '@/services/bookings'
import { firstName } from './booking-copy'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** True when the shop kept the deposit and hasn't given any back. */
export const canRefundDeposit = (booking: ShopBooking) =>
  !booking.depositRefund &&
  Boolean(booking.depositPaidAt) &&
  booking.deposit > 0 &&
  (booking.status === 'no_show' ||
    (booking.status === 'cancelled' && booking.depositKept))

/** The shop's "…" menu on a booking, with what each state allows. */
export function BookingOptionsDrawer({ booking, closeDrawer }: Props) {
  const router = useRouter()
  const swapDrawer = useSwapDrawer()
  const receipt = useBookingReceipt(booking.customer.name ?? booking.customer.phone)
  const confirmed = booking.status === 'confirmed'
  const recordId = booking.customer.recordId
  const go = (href: string) => {
    closeDrawer()
    router.push(href)
  }
  const when = <T,>(ok: boolean, option: T): T[] => (ok ? [option] : [])

  const people: SheetOption[] = when(Boolean(recordId), {
    icon: <UserCircleIcon />,
    label: 'View customer',
    onSelect: () => go(`/customers/${recordId}`),
  })
  const plans: SheetOption[] = [
    ...when(confirmed, {
      icon: <CalendarDotsIcon />,
      label: 'Reschedule',
      onSelect: () => swapDrawer({ type: 'booking-suggest-time', props: { booking } }),
    }),
    ...when(Boolean(booking.assignees?.length), {
      icon: <UserSwitchIcon />,
      label: 'Change who attends',
      onSelect: () => swapDrawer({ type: 'booking-assign', props: { booking } }),
    }),
    {
      icon: <ChatCircleIcon />,
      label: `Message ${firstName(booking.customer.name)}`,
      onSelect: () => go('/messages'),
    },
  ]
  const paid = bookingPaid(booking) > 0
  const money: SheetOption[] = [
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
      onSelect: () => swapDrawer({ type: 'booking-cancel', props: { booking } }),
    }),
    ...when(canRefundDeposit(booking), {
      icon: <ArrowCounterClockwiseIcon />,
      label: 'Refund the deposit',
      onSelect: () => swapDrawer({ type: 'booking-refund', props: { booking } }),
    }),
  ]
  return <OptionsSheet closeDrawer={closeDrawer} groups={[people, plans, money]} />
}
