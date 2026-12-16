'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Check, ChevronDown, ChevronRight, Plus, Search } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout/MerchantAvatar'
import { Button, Input, LoaderCircle } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  naira,
  type BookableService,
  type ServiceCatalogue,
} from '@/services/bookings'

const ALL = 'all'

interface PickServicesStepProps {
  customer: { name: string; photoUrl?: string }
  catalogue?: ServiceCatalogue
  isLoading: boolean
  picked: string[]
  onToggle: (serviceId: string) => void
  onNext: () => void
  onClose: () => void
}

/** Services under their categories, in the shop's order. */
function groups(catalogue?: ServiceCatalogue) {
  const services = catalogue?.services ?? []
  const categories = catalogue?.categories ?? []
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

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'h-9 w-auto shrink-0 rounded-full border px-4 text-[14px] font-medium',
        active
          ? 'border-black bg-black text-white hover:bg-black/90 hover:text-white'
          : 'border-[#E5E7EB] bg-white text-black hover:bg-[#F4F6F8] hover:text-black',
      )}
    >
      {children}
    </Button>
  )
}

function ServiceRow({
  service,
  picked,
  onToggle,
}: {
  service: BookableService
  picked: boolean
  onToggle: () => void
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 px-4 py-2.5',
        picked && 'bg-[#F9FAFB]',
      )}
    >
      <div className="relative size-16 shrink-0 overflow-hidden rounded-[8px] bg-[#F3F4F6]">
        <Image
          src={service.imageUrl || '/images/product_avatar.png'}
          alt=""
          fill
          sizes="64px"
          className={service.imageUrl ? 'object-cover' : 'object-contain p-2'}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-bold text-black">
          {service.name}
        </p>
        <p className="mt-0.5 text-[13px] font-medium text-[#6B7280]">
          {formatDuration(service.durationMinutes)}
        </p>
        <p className="mt-1 text-[14px] font-medium text-black">
          {naira(service.price)}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onToggle}
        aria-pressed={picked}
        aria-label={picked ? `Remove ${service.name}` : `Add ${service.name}`}
        className="size-10 shrink-0 rounded-[10px] bg-[#F1F1F1] text-black hover:bg-[#E5E7EB] hover:text-black"
      >
        {picked ? <Check className="size-4" /> : <Plus className="size-4" />}
      </Button>
    </div>
  )
}

/** "Pick a service": the shop's bookable services, any number of them. */
export function PickServicesStep({
  customer,
  catalogue,
  isLoading,
  picked,
  onToggle,
  onNext,
  onClose,
}: PickServicesStepProps) {
  const [activeId, setActiveId] = useState(ALL)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const all = groups(catalogue)
  const needle = query.trim().toLowerCase()
  const shown = (activeId === ALL ? all : all.filter((g) => g.id === activeId))
    .map((group) => ({
      ...group,
      services: group.services.filter((service) =>
        service.name.toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.services.length > 0)
  const count = picked.length

  return (
    <div className="relative flex h-[85dvh] min-h-0 w-full flex-col bg-white font-satoshi">
      <header className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-2">
        <MerchantAvatar profilePhotoUrl={customer.photoUrl} alt={customer.name} />
        <p className="min-w-0 flex-1 truncate text-[17px] font-bold text-black">
          {customer.name}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
          className="hover:text-black"
        >
          <ChevronDown className="size-6" />
        </Button>
      </header>

      <div className="scrollbar-hide flex shrink-0 items-center gap-2 overflow-x-auto px-4 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Search services"
          aria-pressed={searching}
          onClick={() => {
            setSearching((open) => !open)
            setQuery('')
          }}
          className="size-9 shrink-0 rounded-full border border-[#E5E7EB] bg-white text-[#6B7280] hover:bg-[#F4F6F8] hover:text-black"
        >
          <Search className="size-4" />
        </Button>
        <Chip active={activeId === ALL} onClick={() => setActiveId(ALL)}>
          All
        </Chip>
        {all.map((group) => (
          <Chip
            key={group.id}
            active={activeId === group.id}
            onClick={() => setActiveId(group.id)}
          >
            {group.name}
          </Chip>
        ))}
      </div>
      {searching && (
        <div className="shrink-0 px-4 pb-2">
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search services"
            aria-label="Search services"
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {isLoading ? (
          <div className="flex justify-center py-16">
            <LoaderCircle />
          </div>
        ) : shown.length === 0 ? (
          <p className="px-4 py-12 text-center text-[14px] font-medium text-[#6B7280]">
            {needle ? 'No services match that.' : 'No services to book yet.'}
          </p>
        ) : (
          shown.map((group) => (
            <section key={group.id} className="mt-2">
              <h2 className="px-4 pb-1 text-[18px] font-bold text-black">
                {group.name}
              </h2>
              {group.services.map((service) => (
                <ServiceRow
                  key={service.id}
                  service={service}
                  picked={picked.includes(service.id)}
                  onToggle={() => onToggle(service.id)}
                />
              ))}
            </section>
          ))
        )}
      </div>

      {count > 0 && (
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#F4F6F8] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-col">
            <p className="text-[15px] font-bold text-black">
              {count} service{count === 1 ? '' : 's'} selected
            </p>
            <Button
              type="button"
              variant="ghost"
              onClick={onNext}
              className="h-auto w-auto justify-start gap-0.5 p-0 text-[13px] font-medium text-[#6B7280] hover:bg-transparent hover:text-black"
            >
              View selection
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
          <Button
            type="button"
            onClick={onNext}
            className="w-auto rounded-full px-7"
          >
            Pick a time
          </Button>
        </footer>
      )}
    </div>
  )
}
