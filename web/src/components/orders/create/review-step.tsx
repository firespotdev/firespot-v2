'use client'

import Image from 'next/image'
import { Image as ImageIcon, Minus, Plus, Trash2, X } from 'lucide-react'
import { OrderTotals, nairaExact } from '@/components/orders/checkout/order-totals'
import { Button } from '@/components/ui'
import type { CheckoutFulfilment, DraftLine } from '@/services/orders'
import { lineKey, subtotalOf } from './order-lines'

interface ReviewStepProps {
  lines: DraftLine[]
  vatRate: number
  shopName?: string
  fulfilment: CheckoutFulfilment | null
  sending: boolean
  onChange: (key: string, delta: number) => void
  /** False once the order holds all the stock of that line's product. */
  canIncrease: (line: DraftLine) => boolean
  onAddMore: () => void
  onChooseFulfilment: () => void
  onSend: () => void
  onClose: () => void
}

const STEP_BUTTON = 'size-9 rounded-[10px] bg-[#EEF0F2] p-0 text-black hover:bg-[#E5E7EB]'

function ReviewLine({
  line,
  canIncrease,
  onChange,
}: {
  line: DraftLine
  canIncrease: boolean
  onChange: (delta: number) => void
}) {
  return (
    <article className="border-b border-[#ECEEF1] py-4 last:border-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[15px] font-medium text-[#111827]">{line.name}</p>
          {line.variantLabel && (
            <p className="mt-0.5 truncate text-sm font-medium text-[#6B7280]">
              {line.variantLabel}
            </p>
          )}
        </div>
        <div className="relative size-12 shrink-0 overflow-hidden rounded-[8px] bg-[#F1F1F1]">
          {line.imageUrl ? (
            <Image src={line.imageUrl} alt="" fill sizes="48px" className="object-cover" />
          ) : (
            <div className="grid size-full place-items-center text-[#9CA3AF]">
              <ImageIcon className="size-4.5" />
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-label={`Remove ${line.name}`}
          onClick={() => onChange(-line.quantity)}
          className={STEP_BUTTON}
        >
          <Trash2 className="size-4" />
        </Button>
        <div className="flex h-9 items-center rounded-[10px] bg-[#EEF0F2]">
          <Button
            type="button"
            variant="ghost"
            aria-label={`Decrease ${line.name} quantity`}
            disabled={line.quantity <= 1}
            onClick={() => onChange(-1)}
            className={STEP_BUTTON}
          >
            <Minus className="size-4" />
          </Button>
          <span className="min-w-8 text-center text-[14px] font-bold">{line.quantity}</span>
          <Button
            type="button"
            variant="ghost"
            aria-label={`Increase ${line.name} quantity`}
            disabled={!canIncrease}
            onClick={() => onChange(1)}
            className={STEP_BUTTON}
          >
            <Plus className="size-4" />
          </Button>
        </div>
        <p className="ml-auto shrink-0 text-[15px] font-bold text-[#111827]">
          {nairaExact(line.unitPrice * line.quantity)}
        </p>
      </div>
    </article>
  )
}

/** "New order": the items, totals, Delivery/Pickup, and Send payment link. */
export function ReviewStep({
  lines,
  vatRate,
  shopName,
  fulfilment,
  sending,
  onChange,
  canIncrease,
  onAddMore,
  onChooseFulfilment,
  onSend,
  onClose,
}: ReviewStepProps) {
  return (
    <div className="flex max-h-[80dvh] min-h-0 w-full flex-col bg-white font-satoshi">
      <header className="flex shrink-0 items-center justify-between px-2 py-3">
        <Button type="button" variant="ghost" size="icon" aria-label="Add items" onClick={onAddMore}>
          <Plus className="size-6" />
        </Button>
        <h2 className="text-[17px] font-bold">New order ({lines.length})</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X className="size-6" />
        </Button>
      </header>

      <main className="min-h-0 overflow-y-auto bg-[#FCFBFB] px-4">
        {lines.map((line) => (
          <ReviewLine
            key={lineKey(line)}
            line={line}
            canIncrease={canIncrease(line)}
            onChange={(delta) => onChange(lineKey(line), delta)}
          />
        ))}
      </main>

      <OrderTotals
        subtotal={subtotalOf(lines)}
        vatRate={vatRate}
        fulfilment={fulfilment}
        onChooseFulfilment={onChooseFulfilment}
        emptyLabel="Customer chooses"
        shopName={shopName}
      />

      <footer className="shrink-0 border-t border-[#F1F1F1] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="button" onClick={onSend} disabled={sending || lines.length === 0}>
          Send payment link
        </Button>
      </footer>
    </div>
  )
}
