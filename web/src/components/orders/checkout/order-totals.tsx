'use client'

import { ChevronRight } from 'lucide-react'
import { placeName } from './place-name'
import { Button } from '@/components/ui'
import type { CheckoutFulfilment } from '@/services/orders'

export const nairaExact = (value: number) =>
  `NGN ${new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`

/** The same kobo rounding the server uses, so the shown total is what's charged. */
export function orderTotals(subtotal: number, vatRate: number, fee: number) {
  const subtotalKobo = Math.round(subtotal * 100)
  const vatKobo = Math.round(subtotalKobo * vatRate)
  const feeKobo = Math.round(fee * 100)
  return {
    vat: vatKobo / 100,
    total: (subtotalKobo + vatKobo + feeKobo) / 100,
  }
}

const fulfilmentLabel = (fulfilment: CheckoutFulfilment, shopName?: string) =>
  fulfilment.mode === 'delivery'
    ? `Delivery · ${fulfilment.areaName}`
    : `Pickup · ${placeName(fulfilment.spotName, shopName)}`

interface OrderTotalsProps {
  subtotal: number
  vatRate: number
  fulfilment: CheckoutFulfilment | null
  onChooseFulfilment: () => void
  /** The Delivery/Pickup row before a choice. */
  emptyLabel?: string
  /** Left off pickup location names, which usually start with it. */
  shopName?: string
}

/** Subtotal, VAT, the Delivery/Pickup choice and the total. */
export function OrderTotals({
  subtotal,
  vatRate,
  fulfilment,
  onChooseFulfilment,
  emptyLabel = 'Add',
  shopName,
}: OrderTotalsProps) {
  const fee = fulfilment?.mode === 'delivery' ? fulfilment.fee : 0
  const { vat, total } = orderTotals(subtotal, vatRate, fee)
  const vatPercent = `${Number((vatRate * 100).toFixed(2))}%`

  return (
    <section className="shrink-0 border-t border-[#F1F1F1] px-4 py-4 text-[15px] font-medium">
      <div className="flex items-center justify-between">
        <span className="text-[#6B7280]">Subtotal</span>
        <span className="text-[#111827]">{nairaExact(subtotal)}</span>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[#6B7280]">VAT ({vatPercent})</span>
        <span className="text-[#111827]">{nairaExact(vat)}</span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="shrink-0 text-[#6B7280]">Delivery/Pickup</span>
        <Button
          type="button"
          variant="ghost"
          onClick={onChooseFulfilment}
          className="h-auto w-auto min-w-0 shrink gap-0.5 p-0 text-[15px] font-bold text-[#0A7AFF] hover:bg-transparent hover:text-[#0A7AFF] has-[>svg]:px-0"
        >
          <span className="truncate">
            {fulfilment ? fulfilmentLabel(fulfilment, shopName) : emptyLabel}
          </span>
          <ChevronRight className="-mr-1.5 size-5" />
        </Button>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-[#F1F1F1] pt-4 text-[16px] font-bold">
        <span>Total</span>
        <span>{nairaExact(total)}</span>
      </div>
    </section>
  )
}
