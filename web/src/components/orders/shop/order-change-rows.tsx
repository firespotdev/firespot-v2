'use client'

import Image from 'next/image'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { ngn } from './order-format'

const STEP_CLASS =
  'size-9 rounded-[10px] bg-[#F1F1F1] p-0 text-black hover:bg-[#E9E9E9] disabled:bg-[#F1F1F1] disabled:text-[#C7C7CC]'

interface ChangeLineRowProps {
  name: string
  /** " · out of stock" after the name. */
  note?: string
  imageUrl?: string
  quantity: number
  /** Present on the shop's sheet; the customer only reads the change. */
  onQuantity?: (quantity: number) => void
  max: number
  /** The amount on the right: a price, "Removed", or a price field. */
  trailing: React.ReactNode
}

/** One order line with its picture, stepper and amount. */
export function ChangeLineRow({
  name,
  note,
  imageUrl,
  quantity,
  onQuantity,
  max,
  trailing,
}: ChangeLineRowProps) {
  return (
    <article className="flex flex-col gap-4 border-b border-[#F1F1F1] pb-4 last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <p className="min-w-0 flex-1 text-[14px] leading-5 font-medium text-[#111827]">
          {name}
          {note && <span> · {note}</span>}
        </p>
        <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-[#F4F6F8]">
          {imageUrl && <Image src={imageUrl} alt="" fill sizes="48px" className="object-cover" />}
          <div className="absolute inset-0 bg-linear-to-b from-black/0 to-black/30" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        {onQuantity ? (
          <>
            <Button
              type="button"
              aria-label={`Remove ${name}`}
              disabled={quantity === 0}
              onClick={() => onQuantity(0)}
              className={STEP_CLASS}
            >
              <Trash2 className="size-4" />
            </Button>
            <div className="flex h-9 items-center rounded-[10px] bg-[#F1F1F1]">
              <Button
                type="button"
                aria-label={`Fewer ${name}`}
                disabled={quantity === 0}
                onClick={() => onQuantity(quantity - 1)}
                className={STEP_CLASS}
              >
                <Minus className="size-4" />
              </Button>
              <span className="w-9 text-center text-[14px] leading-4.25 font-bold tracking-[-0.4px]">
                {quantity}
              </span>
              <Button
                type="button"
                aria-label={`More ${name}`}
                disabled={quantity >= max}
                onClick={() => onQuantity(quantity + 1)}
                className={STEP_CLASS}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </>
        ) : (
          <span className="flex h-9 min-w-9 items-center justify-center rounded-[10px] bg-[#F1F1F1] px-3 text-[14px] font-bold tracking-[-0.4px]">
            ×{quantity}
          </span>
        )}
        {typeof trailing === 'string' ? (
          <p className="ml-auto text-[14px] leading-4.5 font-bold text-[#111827]">{trailing}</p>
        ) : (
          <div className="ml-auto">{trailing}</div>
        )}
      </div>
    </article>
  )
}

interface TotalRowProps {
  label: string
  value: string
  strong?: boolean
  className?: string
}

export function TotalRow({ label, value, strong, className }: TotalRowProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between text-[14px] leading-5',
        strong ? 'font-bold text-[#111827]' : 'font-medium',
        className,
      )}
    >
      <span className={strong ? undefined : 'text-[#6B7280]'}>{label}</span>
      <span className={strong ? undefined : 'text-[#111827]'}>{value}</span>
    </div>
  )
}

/** Subtotal, VAT and delivery of a changed order. */
export function ChangeCharges({
  subtotal,
  vat,
  vatRate,
  deliveryFee,
  pickup,
}: {
  subtotal: number
  vat: number
  vatRate: number
  deliveryFee: number
  pickup: boolean
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-[#F1F1F1] pb-4">
      <TotalRow label="Subtotal" value={ngn(subtotal)} />
      <TotalRow label={`VAT (${+(vatRate * 100).toFixed(2)}%)`} value={ngn(vat)} />
      <TotalRow
        label={pickup ? 'Pickup' : 'Delivery'}
        value={pickup && deliveryFee === 0 ? 'Free' : ngn(deliveryFee)}
      />
    </div>
  )
}
