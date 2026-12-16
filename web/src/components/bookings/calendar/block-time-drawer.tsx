'use client'

import { useState } from 'react'
import { ClockIcon } from '@phosphor-icons/react'
import { Button, Spinner, TagFooter, showNotificationToast } from '@/components/ui'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { DateField } from '@/components/bookings/date-and-times'
import { todayIn, useBlockTime, type BlockTimeInput } from '@/services/bookings'

interface Props {
  /** The day the calendar was showing. */
  date: string
  closeDrawer: () => void
}

const LABEL = 'text-[12px] leading-4 font-medium text-[#545F6C]'
const PILL = 'h-12 w-full rounded-[40px] text-[16px] font-bold'

/** Every half hour of the day, "09:00" with "9:00 AM" to show. */
const TIMES = Array.from({ length: 48 }, (_, index) => {
  const hour = Math.floor(index / 2)
  const minute = index % 2 ? '30' : '00'
  const value = `${String(hour).padStart(2, '0')}:${minute}`
  const label = `${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`
  return { value, label }
})

function TimeSelect({
  placeholder,
  value,
  onChange,
}: {
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={placeholder}
        className="h-11 w-full rounded-lg border border-[#DDDDDD] bg-white px-4 text-[14px] font-medium text-black [&>svg:last-child]:hidden"
      >
        <SelectValue placeholder={placeholder} />
        <ClockIcon className="size-4 text-[#6B7280]" aria-hidden />
      </SelectTrigger>
      <SelectContent className="max-h-64">
        {TIMES.map((time) => (
          <SelectItem key={time.value} value={time.value}>
            {time.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Block time: a From and To on a date, or the whole day. */
export function BlockTimeDrawer({ date, closeDrawer }: Props) {
  const today = todayIn()
  const [day, setDay] = useState(date < today ? today : date)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const block = useBlockTime()

  const submit = (input: BlockTimeInput, done: string) =>
    block.mutate(input, {
      onSuccess: () => {
        closeDrawer()
        showNotificationToast({ message: done, mode: 'success' })
      },
      onError: (error) =>
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t block that time'),
          mode: 'error',
        }),
    })

  const blockTime = () => {
    if (!from || !to) {
      showNotificationToast({ message: 'Pick a From and To time', mode: 'error' })
      return
    }
    if (to <= from) {
      showNotificationToast({ message: 'To must be after From', mode: 'error' })
      return
    }
    submit({ date: day, from, to }, 'Time blocked')
  }

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader title="Block time" onClose={closeDrawer} />
      <div className="flex flex-col gap-5 px-4 pb-4">
        <DateField date={day} onDate={setDay} />
        <div className="flex flex-col gap-2">
          <p className={LABEL}>Time</p>
          <div className="grid grid-cols-2 gap-3">
            <TimeSelect placeholder="From" value={from} onChange={setFrom} />
            <TimeSelect placeholder="To" value={to} onChange={setTo} />
          </div>
        </div>
        <div className="flex flex-col gap-3 pt-2">
          <Button
            type="button"
            disabled={block.isPending}
            onClick={blockTime}
            className={`${PILL} bg-black text-white hover:bg-black/90`}
          >
            {block.isPending ? <Spinner /> : 'Block this time'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={block.isPending}
            onClick={() => submit({ date: day, wholeDay: true }, 'Whole day blocked')}
            className={`${PILL} bg-[#FBE1E1] text-[#E5383B] hover:bg-[#F8D3D3] hover:text-[#E5383B]`}
          >
            Block the whole day
          </Button>
        </div>
      </div>
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
