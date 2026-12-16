'use client'

import { useState } from 'react'
import { CaretRightIcon } from '@phosphor-icons/react'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { ChangeLineRow, TotalRow } from '@/components/orders/shop/order-change-rows'
import { ngn } from '@/components/orders/shop/order-format'
import { useDrawerStore } from '@/services/drawer'
import { useUserProfile } from '@/services/users'
import {
  useSendQuote,
  useServiceCatalogue,
  type DepositRule,
  type ShopBooking,
} from '@/services/bookings'
import { firstName } from './booking-copy'

const MAX_QUANTITY = 99
const MAX_PRICE = 100_000_000

interface DraftLine {
  key: string
  name: string
  imageUrl?: string
  quantity: number
  price: number
}

interface Props {
  booking: ShopBooking
  onSent: () => void
  closeDrawer: () => void
}

/** The API's own rule: a share of the total, or a fixed amount up to it. */
export function quoteDeposit(total: number, rule?: DepositRule) {
  if (!rule || total <= 0) return 0
  return rule.depositType === 'PERCENTAGE'
    ? Math.round((total * rule.amount) / 100)
    : Math.min(total, rule.amount)
}

/** "Deposit (25%)" for a percentage rule. */
const depositTitle = (rule?: DepositRule) =>
  rule?.depositType === 'PERCENTAGE' ? `Deposit (${rule.amount}%)` : 'Deposit'

/** Digits only, so "85,000" reads as 85000. */
const toPrice = (text: string) =>
  Math.min(MAX_PRICE, Number(text.replace(/\D/g, '')) || 0)

/** Quotes / Send quote: price each line, then send it to the customer. */
export function SendQuoteDrawer({ booking, onSent, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const { data: profile } = useUserProfile()
  const rule = useServiceCatalogue(profile?.id).data?.deposit
  const send = useSendQuote()
  const [lines, setLines] = useState<DraftLine[]>(() =>
    booking.services.map((service) => ({
      key: service.id,
      name: service.name,
      imageUrl: service.imageUrl,
      quantity: 1,
      price: service.price,
    })),
  )
  const total = lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
  const deposit = quoteDeposit(total, rule)

  const change = (key: string, patch: Partial<DraftLine>) =>
    setLines((current) =>
      current
        .map((line) => (line.key === key ? { ...line, ...patch } : line))
        .filter((line) => line.quantity > 0),
    )

  const submit = () =>
    send.mutate(
      {
        id: booking.id,
        lines: lines.map(({ name, quantity, price }) => ({ name, quantity, price })),
      },
      {
        onSuccess: () => {
          closeAll()
          onSent()
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t send this quote'),
            mode: 'error',
          }),
      },
    )

  return (
    <div className="flex flex-col bg-white font-satoshi">
      <SheetHeader
        title={`Quote for ${firstName(booking.customer.name)}`}
        onClose={closeDrawer}
      />
      <div className="flex flex-col gap-4 bg-[#FAFAFA] px-4 py-4">
        {lines.map((line) => (
          <ChangeLineRow
            key={line.key}
            name={line.name}
            imageUrl={line.imageUrl}
            quantity={line.quantity}
            max={MAX_QUANTITY}
            onQuantity={(quantity) => change(line.key, { quantity })}
            trailing={
              <label className="flex items-center gap-1 text-[14px] leading-4.5 font-bold text-[#111827]">
                NGN
                <Input
                  inputMode="numeric"
                  aria-label={`Price for ${line.name}`}
                  value={line.price > 0 ? line.price.toLocaleString('en-NG') : ''}
                  placeholder="0"
                  onChange={(event) =>
                    change(line.key, { price: toPrice(event.target.value) })
                  }
                  className="h-9 w-28 rounded-[10px] border-[#EBEBEB] bg-white px-2 text-right text-[14px] font-bold shadow-none"
                />
              </label>
            }
          />
        ))}
      </div>
      <div className="flex flex-col gap-3 px-4 pt-4">
        <TotalRow label="Subtotal" value={ngn(total)} />
        <div className="flex items-center justify-between text-[14px] leading-5 font-medium">
          <span className="text-[#6B7280]">{depositTitle(rule)}</span>
          <span className="flex items-center gap-1 font-bold text-[#0075FF]">
            {ngn(deposit)}
            <CaretRightIcon weight="bold" className="size-3.5" aria-hidden />
          </span>
        </div>
        <div className="h-px bg-[#F1F1F1]" />
        <TotalRow label="Total" value={ngn(total)} strong />
      </div>
      <div className="px-4 pt-5 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={total <= 0 || lines.length === 0 || send.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-black text-[16px] leading-6 font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {send.isPending ? <Spinner /> : 'Send quote'}
        </Button>
      </div>
    </div>
  )
}
