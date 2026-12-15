'use client'

import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { formatAmount } from '@/components/pay/utils'
import { useDrawerStore } from '@/services/drawer'
import { useMyBookingChanges, type Booking } from '@/services/bookings'
import { bookingErrorMessage } from './api-error'

interface Props {
  booking: Booking
  closeDrawer: () => void
}

const HOUR_MS = 3_600_000

/** Inside the shop's window, or a shop with no free cancellations. */
export function keepsDeposit(booking: Booking, now = Date.now()): boolean {
  const hours = booking.merchant.freeCancelHours
  if (!booking.depositPaidAt || booking.deposit <= 0) return false
  if (hours === null || hours === undefined) return true
  return new Date(booking.startsAt).getTime() - now < hours * HOUR_MS
}

/** Booking details / Cancel: what happens to the deposit, then keep or cancel. */
export function CancelMyBookingDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const { cancel } = useMyBookingChanges()
  const kept = keepsDeposit(booking)
  const hours = booking.merchant.freeCancelHours
  const deposit = `NGN ${formatAmount(booking.deposit)}`
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const body = !paid
    ? 'The shop will be told you can’t make it.'
    : kept
      ? hours === null || hours === undefined
        ? `The shop keeps your ${deposit} deposit if you cancel.`
        : `It is less than ${hours} hours to your appointment, so the shop keeps your ${deposit} deposit.`
      : `Your ${deposit} deposit comes back to you.`

  const submit = () =>
    cancel.mutate(booking.id, {
      onSuccess: () => {
        closeAll()
        showNotificationToast({
          message: paid && !kept ? 'Booking cancelled. Your deposit is on its way back.' : 'Booking cancelled',
        })
      },
      onError: (error) =>
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t cancel this booking'),
          mode: 'error',
        }),
    })

  return (
    <div className="flex flex-col gap-6 bg-white px-4 pt-6 pb-[max(env(safe-area-inset-bottom),16px)] font-satoshi">
      <div className="flex flex-col gap-2 text-center">
        <h2 className="text-[20px] leading-6 font-bold -tracking-[0.4px] text-black">
          Cancel this booking?
        </h2>
        <p className="text-[14px] leading-5 font-medium text-black/50">{body}</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          disabled={cancel.isPending}
          onClick={closeDrawer}
          className="h-12 w-full rounded-full bg-black text-[16px] font-bold text-white hover:bg-black/90"
        >
          Keep booking
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={cancel.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-[#F9DEDC] text-[16px] font-bold text-[#E5383B] hover:bg-[#F9DEDC]/80 hover:text-[#E5383B]"
        >
          {cancel.isPending ? <Spinner /> : 'Cancel booking'}
        </Button>
      </div>
    </div>
  )
}
