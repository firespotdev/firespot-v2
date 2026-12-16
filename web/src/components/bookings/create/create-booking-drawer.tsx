'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { showNotificationToast } from '@/components/ui'
import {
  bookingErrorMessage,
  isTimeTaken,
} from '@/components/bookings/customer/api-error'
import { firstName } from '@/components/bookings/shop/booking-copy'
import { useDrawerStore } from '@/services/drawer'
import {
  formatDuration,
  todayIn,
  useBookingSlots,
  useCreateShopBooking,
  useServiceCatalogue,
  type CreatedShopBooking,
} from '@/services/bookings'
import type { Customer } from '@/services/customers/customersApi'
import { useUserProfile } from '@/services/users'
import { PickServicesStep } from './pick-services-step'
import { ReviewBookingStep } from './review-booking-step'

type Step = 'services' | 'review'

const toggled = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]

/** What the shop is told once the booking is made. */
function sentMessage(sent: CreatedShopBooking, who: string) {
  if (!sent.texted) {
    return `${who} is booked in, but the text didn’t go. Let them know yourself.`
  }
  return sent.status === 'confirmed'
    ? `${who} is booked in. We’ve texted them.`
    : `Deposit link sent to ${who}`
}

/**
 * Create booking: pick services, then a time, and text the customer a
 * deposit link. The steps sit in one sheet, so nothing stacks.
 */
export function CreateBookingDrawer({ customer }: { customer: Customer }) {
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)
  const { data: profile } = useUserProfile()
  const merchantId = profile?.id ?? ''
  const catalogue = useServiceCatalogue(merchantId || undefined)
  const [step, setStep] = useState<Step>('services')
  const [picked, setPicked] = useState<string[]>([])
  const [date, setDate] = useState(todayIn)
  const [slot, setSlot] = useState<string>()
  const slots = useBookingSlots(
    merchantId,
    step === 'review' ? picked : [],
    date,
  )
  const create = useCreateShopBooking()
  const who = firstName(customer.name) || customer.name
  const holder = useRef<HTMLDivElement>(null)

  // The sheet keeps its scroll between steps; each step starts at its top.
  useLayoutEffect(() => {
    holder.current?.closest('[data-vaul-drawer]')?.scrollTo({ top: 0 })
  }, [step])
  const hold = (content: ReactNode) => (
    <div ref={holder} className="contents">
      {content}
    </div>
  )

  const services = (catalogue.data?.services ?? []).filter((service) =>
    picked.includes(service.id),
  )
  const minutes = services.reduce((sum, s) => sum + s.durationMinutes, 0)
  const count = services.length
  const dateLabel = `Date • ${count} service${count === 1 ? '' : 's'} (${formatDuration(minutes)})`

  const pickDate = (next: string) => {
    setDate(next)
    setSlot(undefined)
  }

  const send = () => {
    if (!slot) return
    create.mutate(
      { customerId: customer._id, serviceIds: picked, startsAt: slot },
      {
        onSuccess: (sent) => {
          closeAllDrawers()
          showNotificationToast({
            message: sentMessage(sent, who),
            mode: sent.texted ? 'success' : 'error',
          })
        },
        onError: (error) => {
          if (isTimeTaken(error)) {
            setSlot(undefined)
            void slots.refetch()
          }
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t make this booking'),
            mode: 'error',
          })
        },
      },
    )
  }

  if (step === 'review' && count > 0) {
    return hold(
      <ReviewBookingStep
        title={`New booking • ${who}`}
        dateLabel={dateLabel}
        date={date}
        onDate={pickDate}
        slots={slots.data}
        isLoading={slots.isPending}
        picked={slot}
        onPick={setSlot}
        sending={create.isPending}
        onSend={send}
        onDiscard={closeAllDrawers}
      />,
    )
  }

  return hold(
    <PickServicesStep
      customer={{ name: customer.name, photoUrl: customer.profilePhotoUrl }}
      catalogue={
        catalogue.data && {
          ...catalogue.data,
          services: catalogue.data.services.filter((s) => !s.quoteFirst),
        }
      }
      isLoading={!merchantId || catalogue.isPending}
      picked={picked}
      onToggle={(id) => setPicked((current) => toggled(current, id))}
      onNext={() => setStep('review')}
      onClose={closeAllDrawers}
    />,
  )
}
