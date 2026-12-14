'use client'

import { CheckCircleIcon, CircleIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import type { AttendanceMode } from '@/services/auth/interface'

const MODES: Array<{ mode: AttendanceMode; label: string; staff: boolean }> = [
  { mode: 'CUSTOMER_PICKS', label: 'Customers pick who they want', staff: true },
  { mode: 'SHOP_ASSIGNS', label: 'I assign each booking', staff: true },
  { mode: 'WHOEVER_FREE', label: 'Whoever is free on the day', staff: true },
  { mode: 'UNASSIGNED', label: 'Leave it unassigned', staff: false },
  { mode: 'JUST_ME', label: "It's just me", staff: false },
]

/** Who attends to customers. Picking staff needs PRO MAX. */
export function AttendanceModeList({
  value,
  onChange,
  staffAllowed,
}: {
  value?: AttendanceMode
  onChange: (mode: AttendanceMode) => void
  staffAllowed: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Who attends to customers"
      className="overflow-hidden rounded-[12px] bg-white"
    >
      {MODES.map(({ mode, label, staff }) => {
        const locked = staff && !staffAllowed
        const checked = value === mode
        return (
          <Button
            key={mode}
            type="button"
            variant="ghost"
            role="radio"
            aria-checked={checked}
            disabled={locked}
            onClick={() => onChange(mode)}
            className="flex h-auto min-h-13 w-full items-center justify-between gap-3 rounded-none border-b border-[#F1F1F1] px-4 py-3 text-left last:border-0 disabled:opacity-100"
          >
            <span className="min-w-0 flex-1">
              <span
                className={`block text-[14px] font-medium ${locked ? 'text-[#9CA3AF]' : 'text-[#111827]'}`}
              >
                {label}
              </span>
              {locked && (
                <span className="mt-0.5 block text-[12px] font-medium text-[#9CA3AF]">
                  Needs PRO MAX and staff
                </span>
              )}
            </span>
            {checked ? (
              <CheckCircleIcon weight="fill" className="size-6 text-[#0075FF]" />
            ) : (
              <CircleIcon className="size-6 text-[#D1D5DB]" />
            )}
          </Button>
        )
      })}
    </div>
  )
}
