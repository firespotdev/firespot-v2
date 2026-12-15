'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  formatSlotDay,
  formatSlotTime,
  naira,
  type Booking,
} from '@/services/bookings'

const STEPS = ['Request', 'Confirmed', 'In progress', 'Done'] as const

/** Request → Confirmed → In progress → Done, with the reached steps dark. */
export function BookingStepper({ booking }: { booking: Booking }) {
  const reached = booking.status === 'confirmed' ? 2 : 1
  return (
    <ol className="flex gap-1.5" aria-label="Booking progress">
      {STEPS.map((step, index) => (
        <li key={step} className="flex-1">
          <span
            className={cn(
              'block h-1 rounded-full',
              index < reached ? 'bg-black' : 'bg-[#E5E7EB]',
            )}
          />
          <span
            className={cn(
              'mt-1.5 block text-[12px] font-bold',
              index < reached ? 'text-black' : 'text-[#9CA3AF]',
            )}
          >
            {step}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** What happens next, in plain words. */
export function BookingStatusCard({ booking }: { booking: Booking }) {
  const shop = booking.merchant.name ?? 'The shop'
  const confirmed = booking.status === 'confirmed'
  return (
    <section className="rounded-[16px] bg-white p-4 shadow-[0px_4px_8px_0px_#0000000A]">
      <h2 className="text-[16px] font-bold text-black">
        {confirmed ? 'You’re booked' : 'Waiting for the shop'}
      </h2>
      <p className="mt-1 text-[14px] leading-[140%] font-medium text-[#6B7280]">
        {confirmed
          ? `${shop} confirmed your booking for ${formatSlotDay(booking.startsAt)}.`
          : `${shop} has until ${booking.respondBy ? formatSlotTime(booking.respondBy) : 'soon'} to accept or decline. If they don’t answer, your ${naira(booking.deposit)} deposit comes back.`}
      </p>
    </section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-bold tracking-[0.5px] text-[#9CA3AF] uppercase">
        {title}
      </h2>
      <div className="divide-y divide-[#F1F1F1] rounded-[16px] bg-white px-4 shadow-[0px_4px_8px_0px_#0000000A]">
        {children}
      </div>
    </section>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 text-[14px] font-medium">
      <span className="text-[#6B7280]">{label}</span>
      <span className="text-right font-bold text-black">{value}</span>
    </div>
  )
}

/** The services and money. */
export function BookingMoneySection({ booking }: { booking: Booking }) {
  const minutes = booking.services.reduce((s, x) => s + x.durationMinutes, 0)
  const count = booking.services.length
  return (
    <Section title="Booking details">
      <Row
        label={`${count} service${count === 1 ? '' : 's'} · ${formatDuration(minutes)}`}
        value={booking.services.map((service) => service.name).join(', ')}
      />
      <Row label="Total" value={naira(booking.total)} />
      <Row label="Deposit" value={naira(booking.deposit)} />
      <Row label="Balance at appointment" value={naira(booking.balance)} />
      <Row
        label="Paid so far"
        value={naira(booking.depositPaidAt ? booking.deposit : 0)}
      />
    </Section>
  )
}

/** Where, when and who. */
export function BookingAppointmentSection({ booking }: { booking: Booking }) {
  return (
    <Section title="Appointment">
      <Row label="Shop" value={booking.merchant.name ?? '—'} />
      <Row
        label="Date"
        value={`${formatSlotDay(booking.startsAt)} – ${formatSlotTime(booking.endsAt)}`}
      />
      <Row label="Attended by" value={booking.staffName ?? 'Anyone free'} />
    </Section>
  )
}

/** What has happened and what comes next. */
export function BookingTimelineSection({ booking }: { booking: Booking }) {
  const steps = [
    {
      title: 'Booking requested',
      detail: booking.requestedAt ? formatSlotDay(booking.requestedAt) : '',
      done: true,
    },
    {
      title: `Deposit paid ${naira(booking.deposit)}`,
      detail: booking.depositPaidAt ? formatSlotDay(booking.depositPaidAt) : '',
      done: Boolean(booking.depositPaidAt),
    },
    {
      title: 'Shop accepts',
      detail: booking.confirmedAt
        ? formatSlotDay(booking.confirmedAt)
        : booking.respondBy
          ? `By ${formatSlotDay(booking.respondBy)}`
          : '',
      done: booking.status === 'confirmed',
    },
    { title: 'Reminders', detail: '24 hrs and 2 hrs before', done: false },
    { title: 'Done · balance paid', detail: `${naira(booking.balance)} at the end`, done: false },
  ].filter((step) => booking.deposit > 0 || !step.title.startsWith('Deposit'))
  return (
    <Section title="Timeline">
      {steps.map((step) => (
        <div key={step.title} className="flex gap-3 py-3">
          <span
            className={cn(
              'mt-1.5 size-2.5 shrink-0 rounded-full',
              step.done ? 'bg-[#24C166]' : 'bg-[#D1D5DB]',
            )}
          />
          <div>
            <p className="text-[14px] font-bold text-black">{step.title}</p>
            {step.detail && (
              <p className="mt-0.5 text-[13px] font-medium text-[#6B7280]">
                {step.detail}
              </p>
            )}
          </div>
        </div>
      ))}
    </Section>
  )
}
