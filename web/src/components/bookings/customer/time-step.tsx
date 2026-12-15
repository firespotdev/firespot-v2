'use client'

import { Button, LoaderCircle } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  addDays,
  formatLongDate,
  formatSlotTime,
  todayIn,
  type BookingSlots,
} from '@/services/bookings'

/** Days offered in the date strip. */
const DAYS_SHOWN = 21

interface TimeStepProps {
  /** Leave out to drop the heading, as inside a sheet with its own title. */
  subtitle?: string
  date: string
  onDate: (date: string) => void
  slots?: BookingSlots
  isLoading: boolean
  picked?: string
  onPick: (slot: string) => void
}

const dayLabel = (date: string) => {
  const at = new Date(`${date}T12:00:00Z`)
  return {
    weekday: at.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short' }),
    day: at.getUTCDate(),
  }
}

/** A date strip, then the open start times on the picked day. */
export function TimeStep({
  subtitle,
  date,
  onDate,
  slots,
  isLoading,
  picked,
  onPick,
}: TimeStepProps) {
  const today = todayIn()
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) =>
    addDays(today, index),
  )
  return (
    <div className="pt-2">
      {subtitle !== undefined && (
        <div className="mb-5 px-4">
          <h2 className="text-[20px] font-bold text-black">Pick a time</h2>
          <p className="mt-1 text-[14px] font-medium text-[#6B7280]">
            {subtitle}
          </p>
        </div>
      )}

      <p className="px-4 text-[13px] font-bold text-[#6B7280]">Date</p>
      <div className="scrollbar-hide mt-2 flex gap-2 overflow-x-auto px-4">
        {days.map((day) => {
          const label = dayLabel(day)
          const active = day === date
          return (
            <Button
              key={day}
              type="button"
              variant="ghost"
              onClick={() => onDate(day)}
              aria-pressed={active}
              aria-label={formatLongDate(day)}
              className={cn(
                'h-16 w-14 shrink-0 flex-col gap-0 rounded-[12px] border',
                active
                  ? 'border-black bg-black text-white hover:bg-black/90 hover:text-white'
                  : 'border-[#E5E7EB] text-black',
              )}
            >
              <span className="text-[12px] font-medium">{label.weekday}</span>
              <span className="text-[17px] font-bold">{label.day}</span>
            </Button>
          )
        })}
      </div>
      <p className="mt-3 px-4 text-[14px] font-bold text-black">
        {formatLongDate(date)}
      </p>

      <p className="mt-5 px-4 text-[13px] font-bold text-[#6B7280]">Time</p>
      {isLoading ? (
        <div className="flex justify-center py-10">
          <LoaderCircle />
        </div>
      ) : !slots || slots.slots.length === 0 ? (
        <p className="px-4 py-8 text-center text-[14px] font-medium text-[#6B7280]">
          Nothing free this day. Try another date.
        </p>
      ) : (
        <div className="mt-2 grid grid-cols-3 gap-2 px-4">
          {slots.slots.map((slot) => {
            const active = slot === picked
            return (
              <Button
                key={slot}
                type="button"
                variant="ghost"
                onClick={() => onPick(slot)}
                aria-pressed={active}
                className={cn(
                  'h-11 rounded-[10px] border text-[14px] font-bold',
                  active
                    ? 'border-black bg-black text-white hover:bg-black/90 hover:text-white'
                    : 'border-[#E5E7EB] text-black',
                )}
              >
                {formatSlotTime(slot, slots.timeZone)}
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}
