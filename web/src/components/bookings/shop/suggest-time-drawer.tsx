'use client'

import { useState } from 'react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import {
  bookingErrorMessage,
  isTimeTaken,
} from '@/components/bookings/customer/api-error'
import { DateField, TimePills } from '@/components/bookings/date-and-times'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useSwapDrawer } from '@/components/orders/use-swap-drawer'
import { useDrawerStore } from '@/services/drawer'
import {
  useShopBookingSlots,
  useSuggestBookingTime,
  type ShopBooking,
} from '@/services/bookings'
import { bookingDay, firstName } from './booking-copy'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** Booking details / Suggest another time: a free time the customer can take instead. */
export function SuggestTimeDrawer({ booking, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const swapDrawer = useSwapDrawer()
  const [date, setDate] = useState(() => bookingDay(booking.startsAt))
  const [picked, setPicked] = useState<string>()
  const slots = useShopBookingSlots(booking.id, date)
  const suggest = useSuggestBookingTime()
  const who = firstName(booking.customer.name)
  // The time asked for is still free to the booking itself; it isn't a choice.
  const asked = new Date(booking.startsAt).getTime()
  const offered = slots.data?.slots.filter(
    (slot) => new Date(slot).getTime() !== asked,
  )

  const pickDate = (next: string) => {
    setDate(next)
    setPicked(undefined)
  }

  const submit = () => {
    if (!picked) return
    suggest.mutate(
      { id: booking.id, startsAt: picked },
      {
        onSuccess: () => {
          closeAll()
          showNotificationToast({ message: `New time sent to ${who}` })
        },
        onError: (error) => {
          if (isTimeTaken(error)) {
            setPicked(undefined)
            void slots.refetch()
          }
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t send the new time'),
            mode: 'error',
          })
        },
      },
    )
  }

  return (
    <div className="flex flex-col bg-white font-satoshi">
      <SheetHeader title="Suggest another time" onClose={closeDrawer} />
      <div className="flex max-h-[60dvh] flex-col gap-6 overflow-y-auto px-4 pb-4">
        <DateField date={date} onDate={pickDate} />
        <TimePills
          key={date}
          slots={offered}
          timeZone={slots.data?.timeZone}
          isLoading={slots.isPending}
          picked={picked}
          onPick={setPicked}
        />
      </div>
      <div className="flex flex-col gap-2 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={!picked || suggest.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-black text-[16px] leading-6 font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {suggest.isPending ? <Spinner /> : 'Suggest new time'}
        </Button>
        {(booking.status === 'requested' || booking.status === 'confirmed') && (
          <Button
            type="button"
            variant="ghost"
            disabled={suggest.isPending}
            onClick={() =>
              swapDrawer({
                type: booking.status === 'requested' ? 'booking-decline' : 'booking-cancel',
                props: { booking },
              })
            }
            className="h-12 w-full rounded-full bg-[#F9DEDC] text-[16px] font-bold text-[#E5383B] hover:bg-[#F9DEDC]/80 hover:text-[#E5383B]"
          >
            Cancel booking
          </Button>
        )}
      </div>
    </div>
  )
}
