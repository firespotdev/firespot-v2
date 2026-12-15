'use client'

import Image from 'next/image'
import { Share, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { PaymentCheckoutFooter } from '@/components/pay/payment-checkout-footer'
import { formatAmount } from '@/components/pay/utils'
import { formatSlotDay, type Booking } from '@/services/bookings'
import { dayAt, money } from '../booking-format'

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

interface DepositPayScreenProps {
  booking: Booking
  onPay: () => void
  onChangeMethod: () => void
  onClose: () => void
  isPaying: boolean
  /** The balance on the day instead of the deposit. */
  balance?: { amount: number; requestedAt: string }
  onShare?: () => void
}

/** "Pay" for a booking's deposit: the shop, the amount, what and when. */
export function DepositPayScreen({
  booking,
  onPay,
  onChangeMethod,
  onClose,
  isPaying,
  balance,
  onShare,
}: DepositPayScreenProps) {
  const { merchant } = booking
  const count = booking.services.length
  const services = `${count} service${count === 1 ? '' : 's'}`
  const depositPaid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  return (
    <div className="h-dvh overflow-hidden bg-white font-satoshi">
      <div className="mx-auto flex h-full max-w-125 flex-col bg-[#F4F6F8]">
        <header className="flex shrink-0 items-center justify-between px-4 py-2">
          {onShare ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onShare}
              aria-label="Share"
              className="rounded-[12px] bg-[#00000014] text-[#868788]"
            >
              <Share className="size-4" />
            </Button>
          ) : (
            <span className="size-9" />
          )}
          <h1 className="text-base font-bold text-black">Pay</h1>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[12px] bg-[#00000014] text-[#868788]"
          >
            <X className="size-4" />
          </Button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 text-center">
          <div className="flex size-24 items-center justify-center overflow-hidden rounded-full border border-[#F1F1F1] bg-[#E9EDF1]">
            <Image
              src={merchant.imageUrl || '/icons/store_solid.svg'}
              alt={merchant.name ?? ''}
              width={merchant.imageUrl ? 96 : 32}
              height={merchant.imageUrl ? 96 : 32}
              className={merchant.imageUrl ? 'size-full object-cover' : ''}
            />
          </div>
          <h2 className="mt-4 text-[20px] leading-[125%] font-bold -tracking-[0.4px] text-black">
            {merchant.name}
          </h2>
          <p className="mt-1 text-sm font-medium text-[#00000080]">
            {balance ? 'Balance' : 'Deposit'} for {services}
          </p>
          <p className="mt-5 font-sofia-pro text-[52px] leading-none font-medium -tracking-[3px] text-black">
            ₦{formatAmount(balance ? balance.amount : booking.deposit)}
          </p>
          {balance ? (
            depositPaid && (
              <p className="mt-5 text-sm font-medium text-[#00000080]">
                For{' '}
                <span className="text-black underline underline-offset-2">
                  {money(booking.deposit)} deposit
                </span>{' '}
                already paid
              </p>
            )
          ) : (
            <p className="mt-5 text-sm font-medium text-[#00000080]">
              Deposit{' '}
              <span className="text-black">
                · ₦{formatAmount(booking.balance)} after
              </span>
            </p>
          )}
          <p className="mt-2 text-sm font-medium text-[#00000066]">
            {balance ? capitalize(dayAt(balance.requestedAt)) : formatSlotDay(booking.startsAt)}
          </p>
        </div>

        <PaymentCheckoutFooter
          merchant={{
            hasPaystackCollection: true,
            paystackCollectionChannels: merchant.paystackChannels ?? [],
          }}
          selectedRail="multiple"
          qrType="dynamic"
          onAction={onPay}
          onChangePaymentMethod={onChangeMethod}
          onChangeAccount={onChangeMethod}
          isSubmitting={isPaying}
        />
      </div>
    </div>
  )
}
