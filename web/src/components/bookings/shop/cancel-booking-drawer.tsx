'use client'

import { useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useSwapDrawer } from '@/components/orders/use-swap-drawer'
import { useDrawerStore } from '@/services/drawer'
import {
  useShopBookingChanges,
  type ShopBooking,
  type ShopCancelReason,
} from '@/services/bookings'
import { money } from '../booking-format'
import { firstName } from './booking-copy'

export const CANCEL_REASONS: Array<{ value: ShopCancelReason; label: string }> = [
  { value: 'not_available', label: 'I’m not available' },
  { value: 'fully_booked', label: 'Fully booked that day' },
  { value: 'service_dropped', label: 'Service not offered any more' },
  { value: 'customer_asked', label: 'Customer asked me to' },
  { value: 'other', label: 'Other' },
]

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** "Why are you cancelling?": a reason, then the deposit goes back in full. */
export function CancelBookingDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const swapDrawer = useSwapDrawer()
  const [reason, setReason] = useState<ShopCancelReason>('not_available')
  const { cancel } = useShopBookingChanges()
  const who = firstName(booking.customer.name)
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0

  const submit = () =>
    cancel.mutate(
      { id: booking.id, reason },
      {
        onSuccess: () => {
          closeAll()
          showNotificationToast({
            message: paid
              ? 'Booking cancelled. The deposit is going back.'
              : 'Booking cancelled',
          })
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t cancel this booking'),
            mode: 'error',
          }),
      },
    )

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <div className="border-b border-[#EBEBEB]">
        <SheetHeader title="Why are you cancelling?" onBack={closeDrawer} onClose={closeDrawer} />
      </div>
      <div className="flex flex-col gap-3 px-3 py-2">
        <div
          role="radiogroup"
          aria-label="Reason"
          className="overflow-hidden rounded-xl border border-[#F4F6F8] bg-white shadow-[0_4px_8px_0_#0000000A]"
        >
          {CANCEL_REASONS.map((option) => {
            const chosen = option.value === reason
            return (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                role="radio"
                aria-checked={chosen}
                onClick={() => setReason(option.value)}
                className="flex h-15 w-full items-center justify-between rounded-none border-b border-[#EBEBEB] px-4.5 text-[14px] leading-4.75 font-bold text-[#0F172A] last:border-b-0 hover:bg-[#F9FAFB]"
              >
                {option.label}
                {chosen && <CheckIcon weight="bold" className="size-5 text-[#24C166]" />}
              </Button>
            )
          })}
        </div>
        {paid && (
          <p className="rounded-lg bg-[#F1F1F1] px-3 py-2.5 text-[13px] leading-4.5 font-medium text-[#6B7280]">
            {who} gets the {money(booking.deposit)} deposit back automatically.
          </p>
        )}
      </div>
      <div className="flex flex-col items-center gap-4 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={cancel.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-[#FF002E] text-[16px] leading-6 font-bold text-white hover:bg-[#E00029] disabled:bg-[#FF002E]/40"
        >
          {cancel.isPending ? <Spinner /> : 'Cancel booking'}
        </Button>
        <p className="text-[14px] leading-5 font-bold text-black/50">
          Just need a different time?{' '}
          <Button
            type="button"
            variant="link"
            onClick={() => swapDrawer({ type: 'booking-suggest-time', props: { booking } })}
            className="inline h-auto w-auto bg-linear-to-r from-[#D72483] to-[#FB5012] bg-clip-text p-0 text-[14px] leading-5 font-bold text-transparent"
          >
            Suggest one instead
          </Button>
        </p>
      </div>
    </div>
  )
}
