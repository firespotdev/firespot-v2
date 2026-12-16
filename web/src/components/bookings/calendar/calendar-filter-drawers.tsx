'use client'

import type { ReactNode } from 'react'
import { useRouter } from '@bprogress/next/app'
import { CheckIcon } from '@phosphor-icons/react'
import { Button, TagFooter } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { todayIn, type CalendarDay } from '@/services/bookings'
import {
  EVERYONE,
  STATUS_CHOICES,
  calendarHref,
  countLabel,
  forStaff,
  matchesStatus,
  statusCount,
  teamLine,
  type CalendarView,
} from './calendar-format'

interface Props {
  view: CalendarView
  day: CalendarDay
  closeDrawer: () => void
}

interface Choice {
  key: string
  title: string
  line: string
  avatar?: ReactNode
}

/** White rows with a tick on the one showing, as on Team and Status. */
function ChoiceRows({
  choices,
  selected,
  onPick,
}: {
  choices: Choice[]
  selected: string
  onPick: (key: string) => void
}) {
  return (
    <div className="mx-3 mb-3 divide-y divide-[#F1F1F1] overflow-hidden rounded-xl bg-white shadow-[0_4px_8px_0_#0000000A]">
      {choices.map((choice) => (
        <Button
          key={choice.key}
          type="button"
          variant="ghost"
          onClick={() => onPick(choice.key)}
          className="flex h-auto w-full items-center gap-3 rounded-none px-3.5 py-3 text-left hover:bg-[#FAFAFA]"
        >
          {choice.avatar}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] leading-5 font-bold text-black">{choice.title}</span>
            <span className="text-[13px] leading-5 font-medium text-[#6B7280]">{choice.line}</span>
          </span>
          {choice.key === selected && (
            <CheckIcon className="size-5 text-[#6B7280]" aria-label="Showing" />
          )}
        </Button>
      ))}
    </div>
  )
}

const avatar = (name: string) => (
  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F7B9A1] text-[14px] font-bold text-black/70">
    {name.charAt(0).toUpperCase()}
  </span>
)

/** Team: whose bookings the calendar shows. */
export function CalendarTeamDrawer({ view, day, closeDrawer }: Props) {
  const router = useRouter()
  const isToday = view.date === todayIn(day.timeZone)
  const everyone = day.bookings.filter((booking) => booking.status !== 'cancelled')
  const choices: Choice[] = [
    {
      key: EVERYONE,
      title: 'Everyone',
      line: isToday ? `${countLabel(everyone.length)} today` : countLabel(everyone.length),
      avatar: avatar('E'),
    },
    ...day.staff.map((person) => ({
      key: person.key,
      title: person.name,
      line: teamLine(
        forStaff(everyone, person.key),
        isToday,
        day.timeZone,
      ),
      avatar: avatar(person.name),
    })),
  ]
  const pick = (staff: string) => {
    closeDrawer()
    router.replace(calendarHref({ ...view, staff }))
  }
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader title="Team" subtitle="Whose bookings to show" onClose={closeDrawer} />
      <ChoiceRows choices={choices} selected={view.staff} onPick={pick} />
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}

/** Status: which bookings the calendar shows. */
export function CalendarStatusDrawer({ view, day, closeDrawer }: Props) {
  const router = useRouter()
  const isToday = view.date === todayIn(day.timeZone)
  const mine = forStaff(day.bookings, view.staff)
  const choices = STATUS_CHOICES.map((choice) => ({
    key: choice.value,
    title: choice.label,
    line: statusCount(
      choice.value,
      mine.filter((booking) => matchesStatus(booking, choice.value)).length,
      isToday,
    ),
  }))
  const pick = (status: string) => {
    closeDrawer()
    router.replace(calendarHref({ ...view, status: status as CalendarView['status'] }))
  }
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader title="Status" subtitle="Which bookings to show" onClose={closeDrawer} />
      <ChoiceRows choices={choices} selected={view.status} onPick={pick} />
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
