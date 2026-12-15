'use client'

import { useState } from 'react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useDrawerStore } from '@/services/drawer'
import {
  formatSlotTime,
  useAnswerBookingTime,
  useMovedBookingSlots,
  type Booking,
} from '@/services/bookings'
import { bookingDay, dayAt } from '../booking-format'
import { DateField, TimePills } from '../date-and-times'
import { bookingErrorMessage, isTimeTaken } from './api-error'

interface Props {
  booking: Booking
  closeDrawer: () => void
}

/**
 * Booking details / New time suggested: the shop's time picked, other free
 * times on offer, or decline and get the deposit back.
 */
export function AnswerTimeDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const answer = useAnswerBookingTime()
  const suggestedDay = bookingDay(booking.startsAt)
  const [date, setDate] = useState(suggestedDay)
  const [picked, setPicked] = useState<string | undefined>(booking.startsAt)
  const slots = useMovedBookingSlots(booking.id, date)
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  // The suggested time is the booking's own: list it once, whatever the API sends.
  const suggestedAt = new Date(booking.startsAt).getTime()
  const times = slots.data
    ? date === suggestedDay
      ? [
          ...slots.data.slots.filter((slot) => new Date(slot).getTime() !== suggestedAt),
          booking.startsAt,
        ].sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
      : slots.data.slots
    : undefined

  const pickDate = (next: string) => {
    setDate(next)
    setPicked(next === suggestedDay ? booking.startsAt : undefined)
  }

  const send = (accept: boolean) =>
    answer.mutate(
      { id: booking.id, accept, startsAt: accept ? picked : undefined },
      {
        onSuccess: (answered) => {
          closeAll()
          showNotificationToast({
            message: accept
              ? `Booked for ${dayAt(answered.startsAt)}`
              : paid
                ? 'Booking closed. Your deposit is on its way back.'
                : 'Booking closed',
            mode: accept ? 'success' : undefined,
          })
        },
        onError: (error) => {
          if (isTimeTaken(error)) void slots.refetch()
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t send your answer'),
            mode: 'error',
          })
        },
      },
    )

  return (
    <div className="flex flex-col bg-white font-satoshi">
      <SheetHeader title="The shop suggested a new time" onClose={closeDrawer} />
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
          disabled={!picked || answer.isPending}
          onClick={() => send(true)}
          className="h-12 w-full rounded-full bg-black text-[16px] font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {answer.isPending && answer.variables?.accept ? (
            <Spinner />
          ) : picked ? (
            `Accept ${formatSlotTime(picked, slots.data?.timeZone)}`
          ) : (
            'Pick a time'
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={answer.isPending}
          onClick={() => send(false)}
          className="h-12 w-full rounded-full bg-[#F9DEDC] text-[16px] font-bold text-[#E5383B] hover:bg-[#F9DEDC]/80 hover:text-[#E5383B]"
        >
          {answer.isPending && !answer.variables?.accept ? (
            <Spinner />
          ) : paid ? (
            'Decline and get my deposit back'
          ) : (
            'Decline'
          )}
        </Button>
      </div>
    </div>
  )
}
