'use client'

import { TagFooter } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useShopBookingDay, type ShopBooking } from '@/services/bookings'
import { firstName, servicesLabel } from '../booking-copy'
import { PersonChoices } from './person-choices'

interface Props {
  booking: ShopBooking
  onPick: (key: string) => void
  closeDrawer: () => void
}

/** "Who’s attending Ifeoma?": the staff and when they're free, then Me. */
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
      <PersonChoices
        people={booking.attendees ?? []}
        pending={checkIn.isPending}
        onPick={onPick}
      />
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
