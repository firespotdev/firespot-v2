import { CheckIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { BookingStatus } from '@/services/bookings'

const STEPS = ['Request', 'Confirmed', 'In progress', 'Done'] as const
/** Quotes / Request draws the first two steps as Quote and Accepted. */
const QUOTE_STEPS = ['Quote', 'Accepted', 'In progress', 'Done'] as const

/** Where each state sits; Done ticks every step. A no-show stays at Confirmed. */
const STEP_OF: Partial<Record<BookingStatus, number>> = {
  confirmed: 1,
  no_show: 1,
  cancelled: 1,
  in_progress: 2,
  done: 4,
}

/** Request · Confirmed · In progress · Done: dots on a dashed line, as drawn. */
export function BookingStepper({
  status,
  step,
  quote = false,
}: {
  status: BookingStatus
  /** A quote-first booking, from its request onwards. */
  quote?: boolean
  /** Overrides where the state sits, for frames that draw it elsewhere. */
  step?: number
}) {
  const current = step ?? STEP_OF[status] ?? 0
  return (
    <ol className="relative flex items-start justify-between" aria-label="Booking progress">
      <span
        aria-hidden
        className="absolute top-2.5 right-6 left-6 border-t border-dashed border-[#D1D5DB]"
      />
      {(quote ? QUOTE_STEPS : STEPS).map((label, index) => (
        <li key={label} className="relative flex w-16 flex-col items-center gap-2">
          <span className="flex size-5 items-center justify-center bg-white">
            <StepDot state={index < current ? 'done' : index === current ? 'active' : 'todo'} />
          </span>
          <span className="text-[12px] leading-4.5 font-medium whitespace-nowrap text-[#111827]">
            {label}
          </span>
        </li>
      ))}
    </ol>
  )
}

function StepDot({ state }: { state: 'done' | 'active' | 'todo' }) {
  return (
    <span
      className={cn(
        'flex size-4 items-center justify-center rounded-full border',
        state === 'done' && 'border-[#24C166] bg-[#24C166]',
        state === 'active' && 'border-[#0075FF] bg-[#0075FF]',
        state === 'todo' && 'border-[#D0D5DD] bg-white',
      )}
    >
      {state === 'done' && <CheckIcon weight="bold" className="size-3 text-white" />}
      {state === 'active' && <span className="size-1 rounded-full bg-[#FDFDFE]" />}
    </span>
  )
}
