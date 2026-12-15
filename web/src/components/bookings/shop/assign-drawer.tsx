'use client'

import { TagFooter, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { useShopBookingChanges, type ShopBooking } from '@/services/bookings'
import { servicesLabel } from './booking-copy'
import { PersonChoices } from './check-in/person-choices'

interface Props {
  booking: ShopBooking
  closeDrawer: () => void
}

/** "Who’s doing this?": people free for the booking's time, or anyone free. */
export function AssignDrawer({ booking, closeDrawer }: Props) {
  const { reassign } = useShopBookingChanges()
  const pick = (attendeeKey: string) =>
    reassign.mutate(
      { id: booking.id, attendeeKey },
      {
        onSuccess: (updated) => {
          closeDrawer()
          showNotificationToast({
            message: updated.staffName
              ? `${updated.staffName} is doing this one`
              : 'Anyone free can take it',
            mode: 'success',
          })
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t change who attends'),
            mode: 'error',
          }),
      },
    )
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <SheetHeader
        title="Who’s doing this?"
        subtitle={servicesLabel(booking)}
        onClose={closeDrawer}
      />
      <PersonChoices
        people={booking.assignees ?? []}
        pending={reassign.isPending}
        onPick={pick}
      />
      <TagFooter className="pt-2 pb-6" />
    </div>
  )
}
