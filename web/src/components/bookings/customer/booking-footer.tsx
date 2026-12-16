'use client'

import Link from 'next/link'
import { useRouter } from '@bprogress/next/app'
import { Button } from '@/components/ui'
import { useMessageShop } from '@/components/orders/customer/use-message-shop'
import { mapLink } from '@/components/orders/shop/order-fulfilment-section'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { useBookingSelectionStore, type Booking } from '@/services/bookings'
import { isClosed } from '../booking-format'

const BAR =
  'sticky bottom-0 z-10 mt-auto flex gap-2 bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]'
const PILL =
  'flex h-10 flex-1 items-center justify-center rounded-[40px] text-[14px] leading-5 font-bold'
const GREY = cn(PILL, 'bg-[#F1F1F1] text-black hover:bg-[#E9EBED]')
const BLACK = cn(PILL, 'bg-black text-white hover:bg-black/90')
const GREEN = cn(PILL, 'bg-[#24C166] text-white hover:bg-[#24C166]/90')

/** The bar at the bottom of the customer's booking, as each state draws it. */
export function BookingFooter({ booking }: { booking: Booking }) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { message, isPending } = useMessageShop()
  const { toggle, clear } = useBookingSelectionStore()
  const shopId = booking.merchant.id

  const messageButton = (
    <Button
      type="button"
      variant="ghost"
      disabled={isPending}
      onClick={() => message(shopId)}
      className={GREY}
    >
      Message
    </Button>
  )

  if (isClosed(booking)) {
    // Other times: the same services, straight to picking a time again.
    const otherTimes = () => {
      clear(shopId)
      booking.services.forEach((service) => toggle(shopId, service.id))
      router.push(`/book?businessId=${encodeURIComponent(shopId)}`)
    }
    return (
      <div className={BAR}>
        {messageButton}
        {!booking.ask && (
          <Button type="button" variant="ghost" onClick={otherTimes} className={GREY}>
            Other times
          </Button>
        )}
        <Link
          href={`/business?businessId=${encodeURIComponent(shopId)}&tab=services`}
          // Cancelled by the shop draws Book again in green.
          className={booking.closedBy === 'shop' && booking.status === 'cancelled' ? GREEN : BLACK}
        >
          Book again
        </Link>
      </div>
    )
  }

  if (booking.status === 'quoted') {
    return (
      <div className={BAR}>
        {messageButton}
        <Link href={`/book/${encodeURIComponent(booking.id)}`} className={BLACK}>
          See the quote
        </Link>
      </div>
    )
  }

  if (booking.status === 'suggested') {
    return (
      <div className={BAR}>
        {messageButton}
        <Button
          type="button"
          onClick={() => openDrawer({ type: 'booking-answer-time', props: { booking } })}
          className={BLACK}
        >
          See the new time
        </Button>
      </div>
    )
  }

  if (booking.status === 'confirmed' && booking.merchant.address) {
    // Booking details / Confirmed: [Change time] [Get directions].
    return (
      <div className={BAR}>
        <Button
          type="button"
          variant="ghost"
          onClick={() => openDrawer({ type: 'booking-change-time', props: { booking } })}
          className={cn(GREY, 'hover:text-black')}
        >
          Change time
        </Button>
        <a
          href={mapLink(booking.merchant.address)}
          target="_blank"
          rel="noreferrer"
          className={BLACK}
        >
          Get directions
        </a>
      </div>
    )
  }

  return <div className={BAR}>{messageButton}</div>
}
