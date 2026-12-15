'use client'

import { Check } from 'lucide-react'
import { Button, TagFooter } from '@/components/ui'
import { formatSlotTime, type Booking } from '@/services/bookings'

interface RequestSentScreenProps {
  booking: Booking
  onDone: () => void
  onView: () => void
}

/** Green "Booking request sent" once the deposit lands. */
export function RequestSentScreen({
  booking,
  onDone,
  onView,
}: RequestSentScreenProps) {
  const shop = booking.merchant.name ?? 'The shop'
  const confirmed = booking.status === 'confirmed'
  const line = confirmed
    ? `${shop} has confirmed your booking. See you then.`
    : booking.respondBy
      ? `${shop} has until ${formatSlotTime(booking.respondBy)} to accept. If they don’t, your deposit comes back.`
      : `Waiting for ${shop} to accept.`

  return (
    <div className="h-dvh overflow-hidden bg-[#24C166] font-satoshi text-white">
      <div className="mx-auto flex h-full max-w-125 flex-col">
        <header className="flex shrink-0 justify-end px-4 py-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onDone}
            className="h-9 w-auto px-1 text-[16px] font-bold text-white hover:bg-transparent hover:text-white"
          >
            Done
          </Button>
        </header>
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-5 text-center">
          <span className="mb-5 grid size-16 shrink-0 place-items-center rounded-full border-4 border-white">
            <Check className="size-9" strokeWidth={3} />
          </span>
          <h1 className="mb-1.5 text-[20px] leading-tight font-bold tracking-[-0.4px]">
            {confirmed ? 'Booking confirmed' : 'Booking request sent'}
          </h1>
          <p className="max-w-80 text-[14px] leading-[125%] font-medium">
            {line}
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={onView}
            className="mt-7 h-11 w-auto rounded-full bg-white px-6 text-[14px] font-bold text-black hover:bg-white/90"
          >
            View booking
          </Button>
        </main>
        <TagFooter
          color="#FFFFFF"
          icon="brand_white"
          className="shrink-0 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        />
      </div>
    </div>
  )
}
