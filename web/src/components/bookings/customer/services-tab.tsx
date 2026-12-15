'use client'

import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { Button, EmptyState, LoaderCircle } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  useBookingSelection,
  useBookingSelectionStore,
  useServiceCatalogue,
  type BookableService,
} from '@/services/bookings'
import { BookingBar } from './booking-bar'
import { ServiceRow } from './service-row'

export const bookHref = (businessId: string) =>
  `/book?businessId=${encodeURIComponent(businessId)}`

function CategoryChip({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'h-10 w-auto shrink-0 rounded-full px-5 text-[13px] font-bold',
        active
          ? 'bg-black text-white hover:bg-black/90 hover:text-white'
          : 'bg-[#F1F3F5] text-black hover:bg-[#E5E7EB]',
      )}
    >
      {label}
    </Button>
  )
}

/** Services grouped under their categories, in the shop's order. */
function groups(
  services: BookableService[],
  categories: Array<{ id: string; name: string }>,
) {
  const named = categories
    .map((category) => ({
      ...category,
      services: services.filter((s) => s.categoryId === category.id),
    }))
    .filter((group) => group.services.length > 0)
  const known = new Set(categories.map((category) => category.id))
  const other = services.filter(
    (service) => !service.categoryId || !known.has(service.categoryId),
  )
  return other.length > 0
    ? [...named, { id: 'other', name: 'Other services', services: other }]
    : named
}

/** A shop's bookable services, and the booking being put together. */
export function ServicesTab({
  businessId,
  isScrolled,
}: {
  businessId: string
  isScrolled?: boolean
}) {
  const router = useRouter()
  const { data, isLoading, isError } = useServiceCatalogue(businessId)
  const picked = useBookingSelection(businessId)
  const toggle = useBookingSelectionStore((state) => state.toggle)
  const [activeId, setActiveId] = useState('all')

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <LoaderCircle />
      </div>
    )
  }
  const services = data?.services ?? []
  if (isError || services.length === 0) {
    return (
      <EmptyState
        emoji="💇🏾‍♀️"
        title="No services to book"
        details="This shop isn't taking bookings right now."
        cta={null}
      />
    )
  }

  const all = groups(services, data?.categories ?? [])
  const shown = activeId === 'all' ? all : all.filter((g) => g.id === activeId)
  const pickedServices = services.filter((s) => picked.includes(s.id))
  const total = pickedServices.reduce((sum, s) => sum + s.price, 0)

  return (
    <div className={pickedServices.length > 0 ? 'pb-28' : 'pb-8'}>
      <div
        className={cn(
          'scrollbar-hide sticky z-20 flex items-center gap-2 overflow-x-auto bg-white px-4 py-3 transition-[top] duration-150',
          isScrolled ? 'top-24' : 'top-11',
        )}
      >
        <CategoryChip
          label="All"
          active={activeId === 'all'}
          onClick={() => setActiveId('all')}
        />
        {all.map((group) => (
          <CategoryChip
            key={group.id}
            label={group.name}
            active={activeId === group.id}
            onClick={() => setActiveId(group.id)}
          />
        ))}
      </div>

      {shown.map((group) => (
        <section key={group.id} className="mt-3">
          <h2 className="px-4 text-[18px] font-bold text-black">
            {group.name}
          </h2>
          {group.services.map((service) => (
            <ServiceRow
              key={service.id}
              businessId={businessId}
              service={service}
              picked={picked.includes(service.id)}
              onToggle={() => toggle(businessId, service.id)}
            />
          ))}
        </section>
      ))}

      {pickedServices.length > 0 && (
        <BookingBar
          count={pickedServices.length}
          total={total}
          onViewSelection={() => router.push(bookHref(businessId))}
          onBook={() => router.push(bookHref(businessId))}
        />
      )}
    </div>
  )
}
