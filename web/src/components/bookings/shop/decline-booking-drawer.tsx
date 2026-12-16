'use client'

import { useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useSwapDrawer } from '@/components/orders/use-swap-drawer'
import { useDrawerStore } from '@/services/drawer'
import {
  useDeclineBooking,
  type DeclineReason,
  type ShopBooking,
} from '@/services/bookings'
import { money } from '../booking-format'
import { DECLINE_REASONS, firstName } from './booking-copy'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** "Why are you declining?": a reason the customer sees, then a full refund. */
export function DeclineBookingDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const swapDrawer = useSwapDrawer()
  const [reason, setReason] = useState<DeclineReason | null>(null)
  const decline = useDeclineBooking()
  const who = firstName(booking.customer.name)
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0

  const submit = () => {
    if (!reason) return
    decline.mutate(
      { id: booking.id, reason },
      {
        onSuccess: () => {
          closeAll()
          showNotificationToast({
            message: paid
              ? 'Request declined. The deposit is going back.'
              : 'Request declined',
          })
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t decline this booking'),
            mode: 'error',
          }),
      },
    )
  }

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <div className="border-b border-[#EBEBEB]">
        <SheetHeader
          title="Why are you declining?"
          onBack={closeDrawer}
          onClose={closeDrawer}
        />
      </div>
      <div className="flex flex-col gap-3 px-3 py-2">
        <div
          role="radiogroup"
          aria-label="Reason"
          className="overflow-hidden rounded-xl border border-[#F4F6F8] bg-white shadow-[0_4px_8px_0_#0000000A]"
        >
          {DECLINE_REASONS.map((option) => {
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
        <p className="rounded-lg bg-[#F1F1F1] px-3 py-2.5 text-[13px] leading-4.5 font-medium text-[#6B7280]">
          {who} will see this reason
          {paid ? ` and gets the ${money(booking.deposit)} deposit back in full` : ''}.
        </p>
      </div>
      <div className="flex flex-col items-center gap-4 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={!reason || decline.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-[#FF002E] text-[16px] leading-6 font-bold text-white hover:bg-[#E00029] disabled:bg-[#FF002E]/40"
        >
          {decline.isPending ? <Spinner /> : 'Decline request'}
        </Button>
        {booking.status === 'requested' && (
        <p className="text-[14px] leading-5 font-bold text-black/50">
          Another time works?{' '}
          <Button
            type="button"
            variant="link"
            onClick={() =>
              swapDrawer({ type: 'booking-suggest-time', props: { booking } })
            }
            className="inline h-auto w-auto bg-linear-to-r from-[#D72483] to-[#FB5012] bg-clip-text p-0 text-[14px] leading-5 font-bold text-transparent"
          >
            Suggest a time
          </Button>
        </p>
        )}
      </div>
    </div>
  )
}
