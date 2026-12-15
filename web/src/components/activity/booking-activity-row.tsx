'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'
import { formatSlotDay, type Booking } from '@/services/bookings'

const STATUS = {
  requested: { label: 'Waiting for the shop', className: 'text-[#B26B00]' },
  confirmed: { label: 'Confirmed', className: 'text-[#1C9E52]' },
} as const

/** One of the customer's bookings, opening its details. */
export function BookingActivityRow({ booking }: { booking: Booking }) {
  const shop = booking.merchant.name || 'Shop'
  const status =
    booking.status === 'confirmed' ? STATUS.confirmed : STATUS.requested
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
