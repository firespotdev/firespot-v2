'use client'

import { CaretRightIcon } from '@phosphor-icons/react'
import { Button, Spinner } from '@/components/ui'
import type { AttendeeChoice } from '@/services/bookings'

interface Props {
  people: AttendeeChoice[]
  pending: boolean
  onPick: (key: string) => void
}

/** People to pick from, each with when they're free, as white rows. */
export function PersonChoices({ people, pending, onPick }: Props) {
  return (
    <div className="flex flex-col gap-2 px-3 pt-1 pb-3">
      {people.map((person) => (
        <Button
          key={person.key}
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => onPick(person.key)}
          className="flex h-auto w-full items-center gap-3 rounded-xl border border-[#F4F6F8] bg-white px-3 py-3 text-left shadow-[0_4px_8px_0_#0000000A] hover:bg-white"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#F7B9A1] text-[14px] font-bold text-black/70">
            {person.name.charAt(0).toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[14px] leading-5 font-bold text-black">{person.name}</span>
            <span className="text-[12px] leading-4 font-medium text-black/50">{person.line}</span>
          </span>
          {pending ? (
            <Spinner />
          ) : (
            <CaretRightIcon weight="bold" className="size-4 text-[#BDBDBD]" aria-hidden />
          )}
        </Button>
      ))}
    </div>
  )
}
