'use client'

import type { RefObject } from 'react'
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui'
import { NumberStepper } from '@/components/shop/number-stepper'
import type { BookingStatus } from '@/services/products/productsApi'

const GAP_STEP_MINUTES = 15
const MAX_GAP_MINUTES = 240

/** 15 minutes to 8 hours, in the steps people book. */
const DURATIONS = [
  15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480,
]

const STATUS_LABELS: Record<BookingStatus, string> = {
  BOOKABLE: 'Bookable',
  PAUSED: 'Paused',
  QUOTE_FIRST: 'Quote first',
}

const STATUS_HINTS: Record<BookingStatus, string> = {
  BOOKABLE: 'Customers can book and pay a deposit.',
  PAUSED: "Hidden from customers until you turn it back on.",
  QUOTE_FIRST: 'Price on request. Customers ask for a quote first.',
}

/** "4 hrs", "1 hr 30 min", "45 min". */
export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const hourText = hours ? `${hours} ${hours === 1 ? 'hr' : 'hrs'}` : ''
  const minuteText = rest ? `${rest} min` : ''
  return [hourText, minuteText].filter(Boolean).join(' ')
}

export function serviceStatusLabel(status: BookingStatus = 'BOOKABLE') {
  return STATUS_LABELS[status]
}

/** How long it takes, beside the price. */
export function ServiceDurationField({
  value,
  onChange,
}: {
  value: number | null
  onChange: (minutes: number) => void
}) {
  return (
    <div className="min-w-0 flex-1">
      <Label>How long it takes</Label>
      <Select
        value={value ? String(value) : ''}
        onValueChange={(next) => onChange(Number(next))}
      >
        <SelectTrigger aria-label="How long it takes">
          <SelectValue placeholder="Select" />
        </SelectTrigger>
        <SelectContent>
          {DURATIONS.map((minutes) => (
            <SelectItem key={minutes} value={String(minutes)}>
              {formatDuration(minutes)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Gap, deposit and status: the booking settings of one service. */
export function ServiceBookingFields({
  gapMinutes,
  onGapChange,
  deposit,
  depositInputRef,
  onDepositChange,
  onDepositBlur,
  status,
  onStatusChange,
}: {
  gapMinutes: number
  onGapChange: (minutes: number) => void
  deposit: string
  depositInputRef: RefObject<HTMLInputElement | null>
  onDepositChange: (input: HTMLInputElement) => void
  onDepositBlur: () => void
  status: BookingStatus
  onStatusChange: (status: BookingStatus) => void
}) {
  return (
    <>
      <NumberStepper
        label="Gap before the next booking"
        value={gapMinutes / GAP_STEP_MINUTES}
        max={MAX_GAP_MINUTES / GAP_STEP_MINUTES}
        onChange={(steps) => onGapChange(steps * GAP_STEP_MINUTES)}
        displayValue={gapMinutes ? `${gapMinutes} minutes` : 'No gap'}
      />
      <div>
        <Label htmlFor="service-deposit">Deposit to book (optional)</Label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-[16px]">
            ₦
          </span>
          <Input
            id="service-deposit"
            ref={depositInputRef}
            value={deposit}
            onBlur={onDepositBlur}
            onChange={(event) => onDepositChange(event.currentTarget)}
            placeholder="Your shop's deposit rule"
            inputMode="decimal"
            className="pl-9 text-[16px]"
          />
        </div>
        <p className="mt-1 text-xs text-[#545F6C]">
          Comes off the bill. Leave empty to use your shop&apos;s deposit.
        </p>
      </div>
      <div>
        <Label>Status</Label>
        <Select
          value={status}
          onValueChange={(next) => onStatusChange(next as BookingStatus)}
        >
          <SelectTrigger aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(STATUS_LABELS) as BookingStatus[]).map((key) => (
              <SelectItem key={key} value={key}>
                {STATUS_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="mt-1 text-xs text-[#545F6C]">{STATUS_HINTS[status]}</p>
      </div>
    </>
  )
}
