'use client'

import { useState } from 'react'
import { Button } from '@/components/ui'
import type { ShopOrder } from '@/services/orders'
import { useUserProfile } from '@/services/users'
import { DetailRow } from '../order-card-parts'
import { ngn } from '../order-format'
import { refundedAfterSale, shopTakeHome } from '../order-refunds'
import { SheetHeader } from './sheet-header'

interface Props {
  order: ShopOrder
  closeDrawer: () => void
}

/** "GTBank **** 4821", the shop's primary payout account. */
export function usePayoutAccount(): string | null {
  const { data: profile } = useUserProfile()
  const accounts = profile?.bankAccounts ?? []
  const account = accounts.find((item) => item.isPrimary) ?? accounts[0]
  return account ? `${account.bankName} **** ${account.accountNumber.slice(-4)}` : null
}

/** Fees and payouts: what the customer paid, the fee, and the payout. */
export function OrderFeesDrawer({ order, closeDrawer }: Props) {
  const [explained, setExplained] = useState(false)
  const account = usePayoutAccount()
  const fee = order.payout.paystackFee + order.payout.firespotFee
  const refunded = refundedAfterSale(order)
  return (
    <div className="flex flex-col bg-white px-4 pb-8 font-satoshi">
      <SheetHeader title="Fees and payouts" onClose={closeDrawer} />
      <div className="flex flex-col gap-4 rounded-xl border border-[#F1F1F1] p-3">
        <div className="flex flex-col gap-3">
          <DetailRow label="Customer paid">{ngn(order.total)}</DetailRow>
          <DetailRow label="Processing fee">{ngn(fee)}</DetailRow>
          {refunded > 0 && <DetailRow label="Refunded">{ngn(refunded)}</DetailRow>}
        </div>
        <div className="h-px bg-[#F1F1F1]" />
        <div className="flex justify-between text-[14px] leading-5 font-bold text-[#24C166]">
          <span>You’ll get</span>
          <span>{ngn(shopTakeHome(order))}</span>
        </div>
      </div>
      <div className="flex flex-col gap-3 pt-3 pb-4">
        {account && <DetailRow label="Paid to">{account}</DetailRow>}
        <DetailRow label="Payout on">Next working day</DetailRow>
      </div>
      {explained && (
        <p className="pb-4 text-[12px] leading-4 font-medium text-[#6B7280]">
          The processing fee is Paystack’s fee ({ngn(order.payout.paystackFee)}) plus
          Firespot’s 0.5% ({ngn(order.payout.firespotFee)}), capped at NGN 500.
        </p>
      )}
      <Button
        type="button"
        variant="ghost"
        onClick={() => setExplained((open) => !open)}
        className="h-10 rounded-[40px] bg-[#F1F1F1] text-[14px] leading-5 font-bold text-black hover:bg-[#E9EBED]"
      >
        Learn more about fees and pricing
      </Button>
    </div>
  )
}
