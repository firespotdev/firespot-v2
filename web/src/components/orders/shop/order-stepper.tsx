import { CheckIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { OrderStatus } from '@/services/orders'

const STEPS = ['Confirm', 'Prepare', 'Ready', 'Done'] as const

const CURRENT: Record<OrderStatus, number> = {
  new: 0,
  preparing: 1,
  ready: 2,
  on_the_way: 3,
  completed: 4,
  cancelled: -1,
}

/** Confirm · Prepare · Ready · Done, as drawn: 16px dots on a thin line. */
export function OrderStepper({ status }: { status: OrderStatus }) {
  const current = CURRENT[status]
  if (current < 0) return null
  const reached = Math.min(current, STEPS.length - 1)
  return (
    <ol className="relative flex items-start justify-between" aria-label="Order progress">
      <span aria-hidden className="absolute top-2.5 right-6 left-6 h-px bg-[#D1D5DB]" />
      <span
        aria-hidden
        className="absolute top-[9.25px] left-6 h-[1.5px] bg-[#24C166]"
        style={{ width: `calc((100% - 48px) * ${reached / (STEPS.length - 1)})` }}
      />
      {STEPS.map((label, index) => (
        <li key={label} className="relative flex w-12 flex-col items-center gap-2">
          <span className="flex size-5 items-center justify-center">
            <StepDot state={index < current ? 'done' : index === current ? 'active' : 'todo'} />
          </span>
          <span className="text-[12px] leading-4.5 font-medium text-[#111827]">{label}</span>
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
