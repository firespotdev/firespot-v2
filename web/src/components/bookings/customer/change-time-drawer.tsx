'use client'

import { useState } from 'react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useDrawerStore } from '@/services/drawer'
import {
  formatSlotTime,
  useMovedBookingSlots,
  useMyBookingChanges,
  type Booking,
} from '@/services/bookings'
import { bookingDay, dayAt, shortDay } from '../booking-format'
import { DateField, TimePills } from '../date-and-times'
import { bookingErrorMessage, isTimeTaken } from './api-error'

interface Props {
  booking: Booking
  closeDrawer: () => void
}

/** Booking details / Change the time: another free time, or keep this one. */
export function ChangeTimeDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const { changeTime } = useMyBookingChanges()
  const [date, setDate] = useState(() => bookingDay(booking.startsAt))
  const [picked, setPicked] = useState<string>()
  const slots = useMovedBookingSlots(booking.id, date)
  // The booking's own time is free to itself; it isn't a new time.
  const current = new Date(booking.startsAt).getTime()
  const times = slots.data?.slots.filter((slot) => new Date(slot).getTime() !== current)

  const pickDate = (next: string) => {
    setDate(next)
    setPicked(undefined)
  }

  const send = () => {
    if (!picked) return
    changeTime.mutate(
      { id: booking.id, startsAt: picked },
      {
        onSuccess: (changed) => {
          closeAll()
          showNotificationToast({
            message: changed.timeChange
              ? 'New time sent to the shop to decide'
              : `Moved to ${dayAt(changed.startsAt)}`,
            mode: 'success',
          })
        },
        onError: (error) => {
          if (isTimeTaken(error)) {
            setPicked(undefined)
            void slots.refetch()
          }
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t change the time'),
            mode: 'error',
          })
        },
      },
    )
  }

  return (
    <div className="flex flex-col bg-white font-satoshi">
      <SheetHeader title="Change the time" onClose={closeDrawer} />
      <div className="flex max-h-[60dvh] flex-col gap-6 overflow-y-auto px-4 pb-4">
        <DateField date={date} onDate={pickDate} />
        <TimePills
          key={date}
          slots={times}
          timeZone={slots.data?.timeZone}
          isLoading={slots.isPending}
          picked={picked}
          onPick={setPicked}
        />
      </div>
      <div className="flex flex-col gap-2 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={!picked || changeTime.isPending}
          onClick={send}
          className="h-12 w-full rounded-full bg-black text-[16px] font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {changeTime.isPending ? <Spinner /> : 'Ask for this time'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={changeTime.isPending}
          onClick={closeDrawer}
          className="h-12 w-full rounded-full bg-[#F1F1F1] text-[16px] font-bold text-black hover:bg-[#E9EBED] hover:text-black"
        >
          Keep {shortDay(booking.startsAt)}, {formatSlotTime(booking.startsAt)}
        </Button>
      </div>
    </div>
  )
}
