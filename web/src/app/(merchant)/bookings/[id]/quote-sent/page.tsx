'use client'

import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { Button, LoaderCircle, TagFooter } from '@/components/ui'
import { firstName } from '@/components/bookings/shop'
import { useShopBooking } from '@/services/bookings'

/** Quotes / Sent: waiting for the customer to pay the deposit. */
export default function QuoteSentPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: booking, isPending } = useShopBooking(id)

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-white">
        <LoaderCircle />
      </div>
    )
  }

  const who = booking ? firstName(booking.customer.name) : 'the customer'
  return (
    <div className="h-dvh overflow-hidden bg-white font-satoshi">
      <div className="mx-auto flex h-full max-w-125 flex-col px-4">
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
          <span
            aria-hidden
            className="mb-6 size-16 animate-spin rounded-full border-[6px] border-[#24C166]/20 border-t-[#24C166] [animation-duration:1.6s]"
          />
          <h1 className="text-[20px] leading-tight font-bold tracking-[-0.4px] text-black">
            Waiting for {who} to accept
          </h1>
          <p className="mt-2 max-w-80 text-[14px] leading-[140%] font-medium text-[#6B7280]">
            {who} has the quote by text. It is valid for 24 hours. The booking
            is confirmed when they pay the deposit.
          </p>
        </main>
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.replace('/bookings?tab=requests')}
          className="h-12 w-full rounded-full bg-[#F1F1F1] text-[16px] font-bold text-black hover:bg-[#E9EBED] hover:text-black"
        >
          Back to bookings
        </Button>
        <TagFooter className="shrink-0 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]" />
      </div>
    </div>
  )
}
