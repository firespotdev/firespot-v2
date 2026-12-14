'use client'

import Image from 'next/image'
import { PenLine } from 'lucide-react'
import { AppCard, Button } from '@/components/ui'
import {
  formatDuration,
  serviceStatusLabel,
} from '@/components/products/service-fields'
import type {
  BookingStatus,
  Product,
} from '@/services/products/productsApi'

const STATUS_STYLES: Record<BookingStatus, string> = {
  BOOKABLE: 'bg-[#E7F8EE] text-[#1E9E54]',
  PAUSED: 'bg-[#EEF0F3] text-[#64748B]',
  QUOTE_FIRST: 'bg-[#FEF1E6] text-[#D9741F]',
}

const naira = (value: number) =>
  `NGN ${new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2 }).format(value)}`

const categoryName = (service: Product) =>
  typeof service.categoryId === 'object' && service.categoryId
    ? service.categoryId.name
    : 'Other'

/** Services in their categories, in the order they were sorted by name. */
function byCategory(services: Product[]) {
  return services.reduce<Array<{ name: string; services: Product[] }>>(
    (groups, service) => {
      const name = categoryName(service)
      const group = groups.find((entry) => entry.name === name)
      return group
        ? groups.map((entry) =>
            entry === group
              ? { ...entry, services: [...entry.services, service] }
              : entry,
          )
        : [...groups, { name, services: [service] }]
    },
    [],
  )
}

function ServiceRow({
  service,
  onEdit,
}: {
  service: Product
  onEdit: (service: Product) => void
}) {
  const status = service.bookingStatus ?? 'BOOKABLE'
  const details = [
    service.durationMinutes ? formatDuration(service.durationMinutes) : null,
    service.gapMinutes ? `${service.gapMinutes} min gap` : null,
  ]
    .filter(Boolean)
    .join(' • ')

  return (
    <div className="flex items-center gap-3 border-b border-[#F1F1F1] px-3 py-3 last:border-0">
      <div className="relative size-12 shrink-0 overflow-hidden rounded-[10px] bg-[#E5E7EB]">
        <Image
          src={service.imageUrl || '/images/product_avatar.png'}
          alt=""
          fill
          sizes="48px"
          className={service.imageUrl ? 'object-cover' : 'object-contain p-2'}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-[#111827]">
          {service.name}
        </p>
        <p className="mt-0.5 truncate text-[12px] font-medium text-[#64748B]">
          {details}
        </p>
        <div className="mt-1 flex items-center gap-2">
          <span className="text-[13px] font-bold text-[#111827]">
            {status === 'QUOTE_FIRST'
              ? 'Price on request'
              : naira(service.price)}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLES[status]}`}
          >
            {serviceStatusLabel(status)}
          </span>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        onClick={() => onEdit(service)}
        aria-label={`Edit ${service.name}`}
        className="size-10 shrink-0 rounded-[10px] bg-[#F1F1F1] p-0"
      >
        <PenLine className="size-4" />
      </Button>
    </div>
  )
}

export function ServiceList({
  services,
  onEdit,
}: {
  services: Product[]
  onEdit: (service: Product) => void
}) {
  return (
    <div className="space-y-5">
      {byCategory(services).map((group) => (
        <section key={group.name}>
          <p className="mb-2 text-sm font-medium text-[#00000066]">
            {group.name} · {group.services.length}{' '}
            {group.services.length === 1 ? 'service' : 'services'}
          </p>
          <AppCard rounded="12" padding="none" className="overflow-hidden">
            {group.services.map((service) => (
              <ServiceRow key={service._id} service={service} onEdit={onEdit} />
            ))}
          </AppCard>
        </section>
      ))}
    </div>
  )
}
