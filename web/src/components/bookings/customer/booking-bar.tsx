'use client'

import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { naira } from '@/services/bookings'

interface BookingBarProps {
  count: number
  total: number
  onViewSelection: () => void
  onBook: () => void
  className?: string
}

/** "2 services · NGN 40,000.00 · Book now" under a shop's services. */
export function BookingBar({
  count,
  total,
  onViewSelection,
  onBook,
  className,
}: BookingBarProps) {
  return (
    <footer
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-125 items-center gap-3 border-t border-[#F1F1F1] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <Button
        type="button"
        variant="ghost"
        onClick={onViewSelection}
        className="h-auto min-w-0 flex-1 flex-col items-start gap-0 p-0 text-left hover:bg-transparent"
      >
        <span className="block text-[14px] font-bold text-[#111827]">
          {count} service{count === 1 ? '' : 's'} · {naira(total)}
        </span>
        <span className="mt-0.5 block text-xs font-medium text-[#9CA3AF]">
          View selection ›
        </span>
      </Button>
      <Button type="button" onClick={onBook} className="h-11 w-auto px-6">
        Book now
      </Button>
    </footer>
  )
}
