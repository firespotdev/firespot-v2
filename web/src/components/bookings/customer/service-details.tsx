'use client'

import Image from 'next/image'
import { Button } from '@/components/ui'
import {
  formatDuration,
  naira,
  type BookableService,
} from '@/services/bookings'

interface ServiceDetailsProps {
  service: BookableService
  picked: boolean
  onToggle: () => void
  /** Quote-first services are asked about instead of added. */
  onAsk: () => void
}

/** A service's photo, price, length and description. */
export function ServiceDetails({
  service,
  picked,
  onToggle,
  onAsk,
}: ServiceDetailsProps) {
  const discounted =
    service.compareAtPrice != null && service.compareAtPrice > service.price
  return (
    <div className="pb-28">
      <div className="relative aspect-square w-full bg-[#F3F4F6]">
        {service.imageUrl && (
          <Image
            src={service.imageUrl}
            alt={service.name}
            fill
            sizes="500px"
            className="object-cover"
            priority
          />
        )}
      </div>
      <div className="px-4 pt-4">
        <h2 className="text-[20px] font-bold text-black">{service.name}</h2>
        {service.quoteFirst ? (
          <p className="mt-1 text-[14px] font-bold text-[#D9741F]">
            Quote first · No fixed price
          </p>
        ) : (
        <div className="mt-1 flex items-baseline gap-2">
          {discounted && (
            <span className="text-[14px] font-medium text-[#9CA3AF] line-through">
              {naira(service.compareAtPrice ?? 0)}
            </span>
          )}
          <span className="text-[18px] font-bold text-black">
            {naira(service.price)}
          </span>
        </div>
        )}
        <p className="mt-1 text-[14px] font-medium text-[#6B7280]">
          Takes {formatDuration(service.durationMinutes)}
        </p>
        {service.description && (
          <p className="mt-4 text-[14px] leading-[150%] font-medium whitespace-pre-line text-[#374151]">
            {service.description}
          </p>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-125 border-t border-[#F1F1F1] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {service.quoteFirst ? (
          <Button type="button" onClick={onAsk} className="h-12 w-full">
            Ask for a quote
          </Button>
        ) : (
          <Button
            type="button"
            variant={picked ? 'outline' : 'default'}
            onClick={onToggle}
            className="h-12 w-full"
          >
            {picked ? 'Remove from booking' : 'Add to booking'}
          </Button>
        )}
      </footer>
    </div>
  )
}
