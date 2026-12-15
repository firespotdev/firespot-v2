'use client'

import { ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui'
import {
  depositFor,
  formatDuration,
  naira,
  type BookableService,
  type DepositRule,
} from '@/services/bookings'

interface SelectionStepProps {
  services: BookableService[]
  deposit?: DepositRule
  /** Null when the shop picks who attends. */
  personLabel: string | null
  onChoosePerson: () => void
  onRemove: (serviceId: string) => void
  onClear: () => void
  onNext: () => void
}

/** "Your booking": the services, total, deposit and who attends. */
export function SelectionStep({
  services,
  deposit,
  personLabel,
  onChoosePerson,
  onRemove,
  onClear,
  onNext,
}: SelectionStepProps) {
  const total = services.reduce((sum, service) => sum + service.price, 0)
  const depositNow = depositFor(services, deposit)
  const share =
    deposit?.depositType === 'PERCENTAGE' && services.every((s) => s.depositAmount == null)
      ? ` (${deposit.amount}%)`
      : ''
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pt-2">
        <h2 className="text-[20px] font-bold text-black">
          Your booking ({services.length})
        </h2>
        <Button
          type="button"
          variant="ghost"
          onClick={onClear}
          className="h-9 w-auto px-2 text-[14px] font-bold text-[#6B7280]"
        >
          Clear
        </Button>
      </div>

      <ul className="mt-2 px-4">
        {services.map((service) => (
          <li
            key={service.id}
            className="flex items-center gap-3 border-b border-[#F1F1F1] py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold text-black">
                {service.name} · {formatDuration(service.durationMinutes)}
              </p>
              <p className="mt-0.5 text-[14px] font-medium text-[#6B7280]">
                {naira(service.price)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onRemove(service.id)}
              aria-label={`Remove ${service.name}`}
              className="size-9 rounded-full bg-[#F1F3F5]"
            >
              <X className="size-4" />
            </Button>
          </li>
        ))}
      </ul>

      <dl className="mt-4 space-y-2 px-4 text-[14px] font-medium">
        <div className="flex justify-between">
          <dt className="text-[#6B7280]">Total</dt>
          <dd className="font-bold text-black">{naira(total)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#6B7280]">Deposit now{share}</dt>
          <dd className="font-bold text-black">{naira(depositNow)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#6B7280]">At your appointment</dt>
          <dd className="font-bold text-black">{naira(total - depositNow)}</dd>
        </div>
      </dl>

      {personLabel !== null && (
        <Button
          type="button"
          variant="ghost"
          onClick={onChoosePerson}
          className="mx-4 mt-5 h-auto justify-between rounded-[12px] border border-[#E5E7EB] px-4 py-3"
        >
          <span className="text-[14px] font-medium text-[#6B7280]">
            Who attends
          </span>
          <span className="flex items-center gap-1 text-[14px] font-bold text-black">
            {personLabel}
            <ChevronRight className="size-4" />
          </span>
        </Button>
      )}

      <div className="mt-auto px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          onClick={onNext}
          disabled={services.length === 0}
          className="h-12 w-full"
        >
          Pick a time
        </Button>
      </div>
    </div>
  )
}
