'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'
import {
  formatSlotDay,
  type Booking,
  type BookingStatus,
} from '@/services/bookings'

const AMBER = 'text-[#B26B00]'
const GREEN = 'text-[#1C9E52]'
const GREY = 'text-[#00000066]'

const STATUS: Partial<
  Record<BookingStatus, { label: string; className: string }>
> = {
  requested: { label: 'Waiting for the shop', className: AMBER },
  suggested: { label: 'New time suggested', className: AMBER },
  asked: { label: 'Waiting for a price', className: AMBER },
  quoted: { label: 'Quote ready', className: AMBER },
  confirmed: { label: 'Confirmed', className: GREEN },
  declined: { label: 'Declined', className: GREY },
  unanswered: { label: 'Expired', className: GREY },
  cancelled: { label: 'Cancelled', className: GREY },
}

/** One of the customer's bookings, opening its details. */
export function BookingActivityRow({ booking }: { booking: Booking }) {
  const shop = booking.merchant.name || 'Shop'
  const status = STATUS[booking.status] ?? {
    label: 'Waiting for the shop',
    className: AMBER,
  }
  return (
    <Link
      href={`/activity/bookings/${booking.id}`}
      className="flex w-full items-center gap-3 text-left"
    >
      <MerchantAvatar
        profilePhotoUrl={booking.merchant.imageUrl}
        alt={shop}
        size={48}
        ownerId={booking.merchant.id}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-black">{shop}</p>
        <p className="mt-0.5 truncate text-xs font-medium text-[#00000066]">
          Booking #{booking.number} · {formatSlotDay(booking.startsAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="text-right">
          <p className="text-[14px] font-bold text-black">
            ₦{booking.total.toLocaleString('en-NG')}
          </p>
          <p className={cn('mt-0.5 text-xs font-medium', status.className)}>
            {status.label}
          </p>
        </div>
        <ChevronRight className="size-4 text-[#C7C7CC]" />
      </div>
    </Link>
  )
}
