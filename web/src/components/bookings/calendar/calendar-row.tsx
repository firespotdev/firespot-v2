'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Button, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import { formatDuration, formatSlotTime, type CalendarBooking } from '@/services/bookings'
import { statusTag } from './calendar-format'

const TIME = 'w-17 shrink-0 text-[14px] leading-5 font-medium text-[#6B7280]'

interface RowProps {
  booking: CalendarBooking
  timeZone: string
  /** One person's calendar leaves their name out of each row. */
  showStaff: boolean
  assigning: boolean
  onAssign: (booking: CalendarBooking) => void
}

/** 9:30 AM · photo · IN PROGRESS · Gel manicure · Kemi • 45 min • Ngozi U. */
export function CalendarRow({ booking, timeZone, showStaff, assigning, onAssign }: RowProps) {
  const tag = statusTag(booking)
  const title =
    booking.serviceCount > 1 ? `${booking.title} + ${booking.serviceCount - 1} more` : booking.title
  return (
    <div className="flex items-center gap-3 px-4 py-4">
      <Link href={`/bookings/${booking.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <span className={TIME}>{formatSlotTime(booking.startsAt, timeZone)}</span>
        <ServiceImage src={booking.imageUrl} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn('text-[11px] leading-4 font-bold tracking-[0.8px] uppercase', tag.className)}>
            {tag.label}
          </span>
          <span className="truncate text-[17px] leading-6 font-medium text-black">{title}</span>
          <span className="truncate text-[14px] leading-5 font-medium text-[#6B7280]">
            {showStaff && booking.staffName && (
              <>
                <span className="text-black">{booking.staffName}</span> ·{' '}
              </>
            )}
            {formatDuration(booking.minutes)} · {booking.customer}
          </span>
        </span>
      </Link>
      {booking.needsSomeone && (
        <Button
          type="button"
          variant="ghost"
          disabled={assigning}
          onClick={() => onAssign(booking)}
          className="h-9 shrink-0 rounded-full bg-[#F1F1F1] px-4 text-[12px] font-bold tracking-[0.8px] text-black hover:bg-[#E9EBED] hover:text-black"
        >
          {assigning ? <Spinner /> : 'ASSIGN'}
        </Button>
      )}
    </div>
  )
}

/** "11:00 AM · Free until 2:00 PM" between one person's bookings. */
export function FreeRow({ from, until, timeZone }: { from: string; until: string; timeZone: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-4">
      <span className={cn(TIME, 'text-[#9CA3AF]')}>{formatSlotTime(from, timeZone)}</span>
      <span className="text-[14px] leading-5 font-medium text-[#9CA3AF]">
        Free until {formatSlotTime(until, timeZone)}
      </span>
    </div>
  )
}

function ServiceImage({ src }: { src: string | null }) {
  return (
    <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[#E5E7EB]">
      <Image
        src={src || '/images/product_avatar.png'}
        alt=""
        fill
        sizes="56px"
        className={src ? 'object-cover' : 'object-contain p-2'}
      />
    </span>
  )
}
