'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Check, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  naira,
  type BookableService,
} from '@/services/bookings'

/** Quotes / Ask for one quote-first service. */
export const quoteHref = (businessId: string, serviceId: string) =>
  `/book/quote?businessId=${encodeURIComponent(businessId)}&serviceId=${encodeURIComponent(serviceId)}`

export const serviceDetailsHref = (businessId: string, serviceId: string) =>
  `/business/service?businessId=${encodeURIComponent(businessId)}&serviceId=${encodeURIComponent(serviceId)}`

interface ServiceRowProps {
  businessId: string
  service: BookableService
  picked: boolean
  onToggle: () => void
}

/** A bookable service: photo, name, price and length, and add or remove. */
export function ServiceRow({
  businessId,
  service,
  picked,
  onToggle,
}: ServiceRowProps) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Link
        href={serviceDetailsHref(businessId, service.id)}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <div className="relative size-16 shrink-0 overflow-hidden rounded-[12px] bg-[#F3F4F6]">
          {service.imageUrl && (
            <Image
              src={service.imageUrl}
              alt={service.name}
              fill
              sizes="64px"
              className="object-cover"
            />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-black">
            {service.name}
          </p>
          {service.quoteFirst ? (
            <p className="mt-0.5 text-[14px] font-bold text-[#D9741F]">
              Quote first
            </p>
          ) : (
            <p className="mt-0.5 text-[14px] font-bold text-black">
              {naira(service.price)}
            </p>
          )}
          <p className="mt-0.5 text-[13px] font-medium text-[#6B7280]">
            {formatDuration(service.durationMinutes)}
          </p>
        </div>
      </Link>
      {service.quoteFirst ? (
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 rounded-full bg-[#F1F3F5] text-black hover:text-black"
        >
          <Link
            href={quoteHref(businessId, service.id)}
            aria-label={`Ask ${service.name} for a quote`}
          >
            <ChevronRight className="size-4" />
          </Link>
        </Button>
      ) : (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onToggle}
        aria-label={picked ? `Remove ${service.name}` : `Add ${service.name}`}
        aria-pressed={picked}
        className={cn(
          'size-9 shrink-0 rounded-full',
          picked
            ? 'bg-black text-white hover:bg-black/90 hover:text-white'
            : 'bg-[#F1F3F5] text-black',
        )}
      >
        {picked ? <Check className="size-4" /> : <Plus className="size-4" />}
      </Button>
      )}
    </div>
  )
}
