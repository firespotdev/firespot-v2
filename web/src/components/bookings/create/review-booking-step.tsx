'use client'

import { Button, Spinner } from '@/components/ui'
import { DateField, TimePills } from '@/components/bookings/date-and-times'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import type { BookingSlots } from '@/services/bookings'

interface ReviewBookingStepProps {
  /** "New booking • Ifeoma" */
  title: string
  /** "Date • 2 services (5 hrs)" */
  dateLabel: string
  date: string
  onDate: (date: string) => void
  slots?: BookingSlots
  isLoading: boolean
  picked?: string
  onPick: (slot: string) => void
  sending: boolean
  onSend: () => void
  onDiscard: () => void
}

/** Create booking / Review: a date and free time, then the deposit link. */
export function ReviewBookingStep({
  title,
  dateLabel,
  date,
  onDate,
  slots,
  isLoading,
  picked,
  onPick,
  sending,
  onSend,
  onDiscard,
}: ReviewBookingStepProps) {
  return (
    <div className="flex flex-col bg-white font-satoshi">
      <SheetHeader title={title} onClose={onDiscard} />
      <div className="flex max-h-[60dvh] flex-col gap-6 overflow-y-auto px-4 pb-4">
        <DateField date={date} onDate={onDate} label={dateLabel} />
        <TimePills
          key={date}
          slots={slots?.slots}
          timeZone={slots?.timeZone}
          isLoading={isLoading}
          picked={picked}
          onPick={onPick}
        />
      </div>
      <div className="flex flex-col gap-2 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={!picked || sending}
          onClick={onSend}
          className="h-12 w-full rounded-full bg-black text-[16px] leading-6 font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {sending ? <Spinner /> : 'Send deposit link'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={sending}
          onClick={onDiscard}
          className="h-12 w-full rounded-full bg-[#F9DEDC] text-[16px] font-bold text-[#E5383B] hover:bg-[#F9DEDC]/80 hover:text-[#E5383B]"
        >
          Discard
        </Button>
      </div>
    </div>
  )
}
