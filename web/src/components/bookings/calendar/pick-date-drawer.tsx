'use client'

import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { Button, TagFooter } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { cn } from '@/lib/utils'
import { addDays, todayIn, useCalendarMonth } from '@/services/bookings'
import { calendarHref, weekOf, type CalendarView } from './calendar-format'

interface Props {
  view: CalendarView
  closeDrawer: () => void
}

const HEADERS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const ARROW = 'size-9 rounded-full bg-[#F1F1F1] p-0 text-black hover:bg-[#E9EBED] hover:text-black'
/** Most dots a day shows; more dots, busier day. */
const MAX_DOTS = 3

const monthTitle = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })

function shiftMonth(month: string, by: number): string {
  const at = new Date(`${month}-01T12:00:00Z`)
  at.setUTCMonth(at.getUTCMonth() + by)
  return at.toISOString().slice(0, 7)
}

/** Whole Monday-to-Sunday weeks covering a month. */
function monthGrid(month: string): string[] {
  const first = weekOf(`${month}-01`)[0]
  const last = addDays(shiftMonth(month, 1) + '-01', -1)
  const days: string[] = []
  for (let date = first; date <= last || days.length % 7 !== 0; date = addDays(date, 1)) {
    days.push(date)
  }
  return days
}

/** Pick a date: a month with dots for how busy each day is. */
export function PickDateDrawer({ view, closeDrawer }: Props) {
  const router = useRouter()
  const [month, setMonth] = useState(view.date.slice(0, 7))
  const { data } = useCalendarMonth(month)
  const today = todayIn()
  const pick = (date: string) => {
    closeDrawer()
    router.replace(calendarHref({ ...view, date }))
  }
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader
        title="Pick a date"
        subtitle="More dots, busier day. Orange needs someone."
        onClose={closeDrawer}
      />
      <div className="mx-3 mb-3 rounded-xl bg-white px-3 pt-4 pb-5 shadow-[0_4px_8px_0_#0000000A]">
        <div className="flex items-center justify-between pb-4">
          <h3 className="text-[18px] leading-6 font-bold text-black">{monthTitle(month)}</h3>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" aria-label="Last month" className={ARROW} onClick={() => setMonth(shiftMonth(month, -1))}>
              <CaretLeftIcon weight="bold" className="size-4" />
            </Button>
            <Button type="button" variant="ghost" aria-label="Next month" className={ARROW} onClick={() => setMonth(shiftMonth(month, 1))}>
              <CaretRightIcon weight="bold" className="size-4" />
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center">
          {HEADERS.map((header) => (
            <span key={header} className="pb-2 text-[11px] leading-4 font-medium tracking-[0.6px] text-[#9CA3AF]">
              {header}
            </span>
          ))}
          {monthGrid(month).map((date) => {
            const inMonth = date.startsWith(month)
            const busy = inMonth ? data?.days[date] : undefined
            const selected = date === view.date
            const past = date < today
            const dots = Math.min(MAX_DOTS, busy?.count ?? 0)
            return (
              <Button
                key={date}
                type="button"
                variant="ghost"
                disabled={!inMonth}
                onClick={() => pick(date)}
                className="flex h-13 flex-col items-center gap-1 p-0 hover:bg-transparent disabled:opacity-100"
              >
                <span
                  className={cn(
                    'flex size-9 items-center justify-center rounded-full text-[16px] leading-5 font-medium',
                    selected && 'bg-black font-bold text-white',
                    !selected && (!inMonth ? 'text-[#D1D5DB]' : past ? 'text-[#9CA3AF]' : 'text-black'),
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                <span className="flex h-1 gap-0.5">
                  {Array.from({ length: dots }, (_, index) => (
                    <span
                      key={index}
                      className={cn(
                        'size-1 rounded-full',
                        busy?.needsSomeone && index === dots - 1
                          ? 'bg-[#F7931E]'
                          : past
                            ? 'bg-[#BDBDBD]'
                            : 'bg-black',
                      )}
                    />
                  ))}
                </span>
              </Button>
            )
          })}
        </div>
      </div>
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
