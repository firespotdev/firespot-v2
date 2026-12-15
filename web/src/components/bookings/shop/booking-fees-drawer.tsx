'use client'

import { useState } from 'react'
import { Button } from '@/components/ui'
import { DetailRow } from '@/components/orders/shop/order-card-parts'
import { usePayoutAccount } from '@/components/orders/shop/drawers/order-fees-drawer'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import type { ShopBooking } from '@/services/bookings'
import { isClosed, money } from '../booking-format'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** Fees and payouts for a deposit, laid out like the order one. */
export function BookingFeesDrawer({ booking, closeDrawer }: Props) {
  const [explained, setExplained] = useState(false)
  const account = usePayoutAccount()
  const closed = isClosed(booking)
  const fee = closed ? 0 : Math.max(0, booking.deposit - booking.payout)
  return (
    <div className="flex flex-col bg-white px-4 pb-8 font-satoshi">
      <SheetHeader title="Fees and payouts" onClose={closeDrawer} />
      <div className="flex flex-col gap-4 rounded-xl border border-[#F1F1F1] p-3">
        <div className="flex flex-col gap-3">
          <DetailRow label="Deposit paid">{money(booking.deposit)}</DetailRow>
          {closed ? (
            <DetailRow label="Refunded">{money(booking.deposit)}</DetailRow>
          ) : (
            <DetailRow label="Processing fee">{money(fee)}</DetailRow>
          )}
          <DetailRow label="Balance at appointment">{money(booking.balance)}</DetailRow>
        </div>
        <div className="h-px bg-[#F1F1F1]" />
        <div className="flex justify-between text-[14px] leading-5 font-bold text-[#24C166]">
          <span>You’ll get</span>
          <span>{money(booking.payout)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-3 pt-3 pb-4">
        {account && <DetailRow label="Paid to">{account}</DetailRow>}
        <DetailRow label="Payout on">
          {booking.status === 'confirmed' ? 'Next working day' : 'Once you accept'}
        </DetailRow>
      </div>
      {explained && (
        <p className="pb-4 text-[12px] leading-4 font-medium text-[#6B7280]">
          The deposit comes off the customer’s total, so they pay the balance at the
          appointment. It becomes a sale when you accept, and goes back in full if
          you decline or the request expires. The processing fee is Paystack’s fee
          plus Firespot’s 0.5%, capped at NGN 500.
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        onClick={() => setExplained((open) => !open)}
        className="h-10 rounded-[40px] bg-[#F1F1F1] text-[14px] leading-5 font-bold text-black hover:bg-[#E9EBED]"
      >
        Learn about deposits and fees
      </Button>
    </div>
  )
}
