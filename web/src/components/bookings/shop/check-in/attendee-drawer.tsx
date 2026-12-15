'use client'

import { CaretRightIcon } from '@phosphor-icons/react'
import { Button, Spinner, TagFooter } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useShopBookingDay, type ShopBooking } from '@/services/bookings'
import { firstName, servicesLabel } from '../booking-copy'

interface Props {
  booking: ShopBooking
  onPick: (key: string) => void
  closeDrawer: () => void
}

/** "Who's attending Ifeoma?": the staff and when they're free, then Me. */
export function AttendeeDrawer({ booking, onPick, closeDrawer }: Props) {
  const { checkIn } = useShopBookingDay()
  const who = firstName(booking.customer.name)
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader
        title={`Who’s attending ${who}?`}
        subtitle={`${servicesLabel(booking)} · nobody assigned yet`}
        onClose={closeDrawer}
      />
      <div className="flex flex-col gap-2 px-3 pt-1 pb-3">
        {(booking.attendees ?? []).map((person) => (
          <Button
            key={person.key}
            type="button"
            variant="ghost"
            disabled={checkIn.isPending}
            onClick={() => onPick(person.key)}
            className="flex h-auto w-full items-center gap-3 rounded-xl border border-[#F4F6F8] bg-white px-3 py-3 text-left shadow-[0_4px_8px_0_#0000000A] hover:bg-white"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F7B9A1] text-[14px] font-bold text-black/70">
              {person.name.charAt(0).toUpperCase()}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[14px] leading-5 font-bold text-black">{person.name}</span>
              <span className="text-[12px] leading-4 font-medium text-black/50">{person.line}</span>
            </span>
            {checkIn.isPending ? (
              <Spinner />
            ) : (
              <CaretRightIcon weight="bold" className="size-4 text-[#BDBDBD]" aria-hidden />
            )}
          </Button>
        ))}
      </div>
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
