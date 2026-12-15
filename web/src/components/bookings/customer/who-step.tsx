'use client'

import { Check } from 'lucide-react'
import { Button, LoaderCircle } from '@/components/ui'
import { cn } from '@/lib/utils'
import { formatSlotDay, type BookingPeople } from '@/services/bookings'

interface WhoStepProps {
  subtitle: string
  people?: BookingPeople
  isLoading: boolean
  picked?: string
  onPick: (key?: string) => void
}

function PersonOption({
  name,
  detail,
  active,
  disabled,
  onClick,
}: {
  name: string
  detail: string
  active: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        'h-auto w-full justify-between rounded-[12px] border px-4 py-3 text-left',
        active ? 'border-black' : 'border-[#E5E7EB]',
      )}
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-bold text-black">{name}</span>
        <span className="mt-0.5 block text-[13px] font-medium text-[#6B7280]">
          {detail}
        </span>
      </span>
      {active && <Check className="size-5 shrink-0" />}
    </Button>
  )
}

const nextText = (prefix: string, at: string | null) =>
  at ? `${prefix} ${formatSlotDay(at)}` : 'Nothing free in the next two weeks'

/** "Who would you like?": anyone free, or a person and when they're next free. */
export function WhoStep({
  subtitle,
  people,
  isLoading,
  picked,
  onPick,
}: WhoStepProps) {
  return (
    <div className="px-4 pt-2">
      <h2 className="text-[20px] font-bold text-black">Who would you like?</h2>
      <p className="mt-1 text-[14px] font-medium text-[#6B7280]">{subtitle}</p>
      {isLoading || !people ? (
        <div className="flex justify-center py-16">
          <LoaderCircle />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <PersonOption
            name="Anyone free"
            detail={nextText('Soonest:', people.anyone)}
            active={!picked}
            disabled={false}
            onClick={() => onPick(undefined)}
          />
          {people.staff.map((person) => (
            <PersonOption
              key={person.key}
              name={person.role ? `${person.name} · ${person.role}` : person.name}
              detail={nextText('Next free', person.nextFree)}
              active={picked === person.key}
              disabled={!person.nextFree}
              onClick={() => onPick(person.key)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
