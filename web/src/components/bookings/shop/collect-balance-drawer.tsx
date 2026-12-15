'use client'

import { useState } from 'react'
import { CaretRightIcon, InfoIcon } from '@phosphor-icons/react'
import { useRouter } from '@bprogress/next/app'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useDrawerStore } from '@/services/drawer'
import { naira, useShopBookingDay, type ShopBooking } from '@/services/bookings'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

const ROW =
  'flex h-12 w-full items-center justify-between rounded-none border-b border-[#F1F1F1] px-4 text-[14px] leading-5 font-medium last:border-b-0'

/** "Collect balance": how much now, what's left after, and how they pay. */
export function CollectBalanceDrawer({ booking, closeDrawer }: Props) {
  const router = useRouter()
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const { collect } = useShopBookingDay()
  const due = booking.balanceDue
  const [amount, setAmount] = useState(due)
  const [editing, setEditing] = useState(false)
  const name = booking.customer.name ?? booking.customer.phone
  const depositPaid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const valid = amount > 0 && amount <= due

  const submit = () =>
    collect.mutate(
      { id: booking.id, amount },
      {
        onSuccess: () => {
          closeAll()
          router.push(`/bookings/${booking.id}/collect`)
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t start collecting'),
            mode: 'error',
          }),
      },
    )

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader
        title="Collect balance"
        subtitle={`${naira(due)} from ${name}`}
        onClose={closeDrawer}
      />
      <div className="flex flex-col gap-3 px-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <div className="flex items-start gap-2 rounded-xl border-2 border-[#0000000A] bg-[#F4F4F4] p-3">
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-black/40" />
          <p className="text-[12px] leading-4 font-medium text-black/40">
            {depositPaid ? `The ${naira(booking.deposit)} deposit is already paid. ` : ''}
            Choose how they pay the rest. Cash is recorded with no fee and no payout.
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#F4F6F8] bg-white shadow-[0_4px_8px_0_#0000000A]">
          {editing ? (
            <div className={ROW}>
              <span className="text-black/50">Paid now</span>
              <Input
                autoFocus
                inputMode="numeric"
                aria-label="Paid now"
                value={amount ? amount.toLocaleString('en-NG') : ''}
                onChange={(event) => {
                  const value = Number(event.target.value.replace(/\D/g, ''))
                  setAmount(Math.min(value, due))
                }}
                onBlur={() => setEditing(false)}
                className="h-8 w-36 rounded-md border-[#DDDDDD] text-right text-[14px] font-medium text-[#24C166]"
              />
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditing(true)}
              className={`${ROW} hover:bg-white`}
            >
              <span className="text-black/50">Paid now</span>
              <span className="flex items-center gap-0.5 text-[#24C166]">
                {naira(amount)} <CaretRightIcon weight="bold" className="size-3.5" />
              </span>
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setEditing(true)}
            className={`${ROW} hover:bg-white`}
          >
            <span className="text-black/50">Left to pay after this</span>
            <span className="flex items-center gap-0.5 text-[#FF002E]">
              {naira(Math.max(0, due - amount))} <CaretRightIcon weight="bold" className="size-3.5" />
            </span>
          </Button>
          <div className={ROW}>
            <span className="text-black/50">Method</span>
            <span className="flex items-center gap-0.5 text-black">
              Firespot QR or link <CaretRightIcon weight="bold" className="size-3.5" />
            </span>
          </div>
        </div>
        <Button
          type="button"
          disabled={!valid || collect.isPending}
          onClick={submit}
          className="h-12 rounded-[48px] bg-black text-[14px] font-bold text-white hover:bg-black/90"
        >
          {collect.isPending ? <Spinner /> : `Collect ${naira(amount)}`}
        </Button>
      </div>
    </div>
  )
}
