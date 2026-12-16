'use client'

import { useState } from 'react'
import { CalendarBlankIcon } from '@phosphor-icons/react'
import { Button, LoaderCircle } from '@/components/ui'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { addDays, formatSlotTime, todayIn } from '@/services/bookings'

/** How far ahead a time can be picked, as on the customer's booking flow. */
const HORIZON_DAYS = 60
/** Times shown before "More", as drawn. */
const FIRST_TIMES = 6

const LABEL = 'text-[12px] leading-4 font-medium text-[#545F6C]'

const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

const asDate = (date: string) => new Date(`${date}T12:00:00`)
const toDay = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`

/** "Friday 20 November 2026" with the calendar icon; opens a month to pick from. */
export function DateField({
  date,
  onDate,
  label = 'Date',
}: {
  date: string
  onDate: (date: string) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const today = todayIn()
  return (
    <div className="flex flex-col gap-2">
      <p className={LABEL}>{label}</p>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="flex h-11 w-full items-center justify-between rounded-lg border border-[#DDDDDD] bg-white px-4 text-[14px] font-medium text-black hover:bg-white"
          >
            {longDate(date)}
            <CalendarBlankIcon className="size-4 text-[#6B7280]" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={asDate(date)}
            disabled={{
              before: asDate(today),
              after: asDate(addDays(today, HORIZON_DAYS)),
            }}
            onSelect={(picked) => {
              if (!picked) return
              onDate(toDay(picked))
              setOpen(false)
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

/** The free start times as pills: the first few, then "More" for the rest. */
export function TimePills({
  slots,
  timeZone,
  isLoading,
  picked,
  onPick,
}: {
  slots?: string[]
  timeZone?: string
  isLoading: boolean
  picked?: string
  onPick: (slot: string) => void
}) {
  const [all, setAll] = useState(false)
  const list = slots ?? []
  const pickedIndex = picked ? list.indexOf(picked) : -1
  const showAll = all || pickedIndex >= FIRST_TIMES
  const shown = showAll ? list : list.slice(0, FIRST_TIMES)
  return (
    <div className="flex flex-col gap-2">
      <p className={LABEL}>Time</p>
      {isLoading ? (
        <div className="flex justify-center py-4">
          <LoaderCircle />
        </div>
      ) : list.length === 0 ? (
        <p className="py-2 text-[14px] font-medium text-[#6B7280]">
          Nothing free this day. Try another date.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {shown.map((slot) => (
            <Pill key={slot} active={slot === picked} onClick={() => onPick(slot)}>
              {formatSlotTime(slot, timeZone)}
            </Pill>
          ))}
          {!showAll && list.length > FIRST_TIMES && (
            <Pill onClick={() => setAll(true)}>More</Pill>
          )}
        </div>
      )}
    </div>
  )
}

function Pill({
  active,
  onClick,
  children,
}: {
  active?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'h-9 w-auto rounded-[20px] px-4 text-[14px] font-medium',
        active
          ? 'bg-black text-white hover:bg-black/90 hover:text-white'
          : 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]',
      )}
    >
      {children}
    </Button>
  )
}
