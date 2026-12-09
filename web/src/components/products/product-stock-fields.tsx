'use client'

import { MinusIcon, PlusIcon } from '@phosphor-icons/react'
import { Button, Input, Label } from '@/components/ui'
import type { Spot } from '@/services/spots'

const MAX_STOCK = 1_000_000

const STEP_BUTTON =
  'size-11 min-h-11 min-w-11 shrink-0 rounded-none p-0 text-black hover:bg-transparent disabled:text-[#C7C7CC] disabled:opacity-100'

/** Product weight, for couriers. Typed as text so "0." can be entered. */
export function ProductWeightField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="min-w-0 flex-1">
      <Label htmlFor="product-weight">
        Weight (for couriers)
      </Label>
      <div className="relative">
        <Input
          id="product-weight"
          inputMode="decimal"
          value={value}
          placeholder="0.0"
          onChange={(event) =>
            onChange(event.target.value.replace(/[^0-9.]/g, '').slice(0, 7))
          }
          className="pr-10 text-[16px]"
        />
        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[14px] font-medium text-[#6B7280]">
          kg
        </span>
      </div>
    </div>
  )
}

function StockStepper({
  label,
  id,
  value,
  onChange,
}: {
  label: string
  id: string
  value: number
  onChange: (value: number) => void
}) {
  const set = (next: number) =>
    onChange(Math.min(MAX_STOCK, Math.max(0, Math.floor(next) || 0)))
  return (
    <div>
      <Label htmlFor={id}>
        {label}
      </Label>
      <div className="flex h-11 items-center rounded-[12px] border border-[#D8DADF] bg-white">
        <Button
          type="button"
          variant="ghost"
          aria-label={`Remove one from ${label}`}
          disabled={value === 0}
          onClick={() => set(value - 1)}
          className={STEP_BUTTON}
        >
          <MinusIcon size={20} className="size-5" />
        </Button>
        <Input
          id={id}
          inputMode="numeric"
          value={String(value)}
          onChange={(event) =>
            set(Number(event.target.value.replace(/\D/g, '')))
          }
          className="h-10 min-w-0 flex-1 border-0 bg-transparent text-center text-[14px] font-medium shadow-none focus-visible:ring-0 md:text-[14px]"
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={`Add one to ${label}`}
          onClick={() => set(value + 1)}
          className={STEP_BUTTON}
        >
          <PlusIcon size={20} className="size-5" />
        </Button>
      </div>
    </div>
  )
}

/**
 * How many the shop has at each of its locations. A shop with one location
 * just sees "Stock".
 */
export function ProductStockFields({
  spots,
  stock,
  onChange,
}: {
  spots: Spot[]
  stock: Record<string, number>
  onChange: (spotId: string, quantity: number) => void
}) {
  return (
    <>
      {spots.map((spot) => (
        <StockStepper
          key={spot._id}
          id={`stock-${spot._id}`}
          label={spots.length === 1 ? 'Stock' : `Stock at ${spot.name}`}
          value={stock[spot._id] ?? 0}
          onChange={(quantity) => onChange(spot._id, quantity)}
        />
      ))}
    </>
  )
}
