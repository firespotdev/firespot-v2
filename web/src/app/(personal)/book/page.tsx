'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import {
  BackButton,
  Button,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import {
  SelectionStep,
  TimeStep,
  WhoStep,
  bookingErrorMessage,
  isTimeTaken,
} from '@/components/bookings/customer'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import {
  formatDuration,
  todayIn,
  useBookingPeople,
  useBookingSelection,
  useBookingSelectionStore,
  useBookingSlots,
  useCreateBooking,
  useServiceCatalogue,
} from '@/services/bookings'

type Step = 'selection' | 'who' | 'time'

function BookPageContent() {
  const router = useRouter()
  const businessId = useSearchParams().get('businessId') || ''
  const shopHref = `/business?businessId=${encodeURIComponent(businessId)}&tab=services`
  const catalogue = useServiceCatalogue(businessId)
  const pickedIds = useBookingSelection(businessId)
  const { toggle, clear } = useBookingSelectionStore()
  const [step, setStep] = useState<Step>('selection')
  const [staff, setStaff] = useState<string | undefined>()
  const [date, setDate] = useState(todayIn)
  const [slot, setSlot] = useState<string | undefined>()
  const [taken, setTaken] = useState(false)
  const createBooking = useCreateBooking()

  const services = (catalogue.data?.services ?? []).filter((service) =>
    pickedIds.includes(service.id),
  )
  const serviceIds = services.map((service) => service.id)
  const canPickStaff = Boolean(catalogue.data?.canPickStaff)
  const people = useBookingPeople(businessId, serviceIds, canPickStaff)
  const slots = useBookingSlots(
    businessId,
    step === 'time' ? serviceIds : [],
    date,
    staff,
  )
  const minutes = services.reduce((sum, s) => sum + s.durationMinutes, 0)
  const subtitle = `${services.length} service${services.length === 1 ? '' : 's'} · ${formatDuration(minutes)}`
  const personName =
    people.data?.staff.find((person) => person.key === staff)?.name ??
    'Anyone free'

  const back = () => {
    if (step === 'time') setStep(canPickStaff ? 'who' : 'selection')
    else if (step === 'who') setStep('selection')
    else router.push(shopHref)
  }

  const book = async () => {
    if (!slot) return
    try {
      const booking = await createBooking.mutateAsync({
        merchantId: businessId,
        serviceIds,
        startsAt: slot,
        staff,
      })
      router.push(`/book/${encodeURIComponent(booking.id)}`)
    } catch (error) {
      if (isTimeTaken(error)) {
        setTaken(true)
        return
      }
      showNotificationToast({
        message: bookingErrorMessage(error, 'Could not book this time. Try again.'),
        mode: 'error',
      })
    }
  }

  if (taken) {
    const again = () => {
      setTaken(false)
      setSlot(undefined)
      void slots.refetch()
    }
    return (
      <PaymentOutcomeScreen
        emoji="😢"
        emojiLabel="Crying face"
        title="That time was just taken"
        message="Someone else booked it first. You haven’t been charged."
        actionLabel="Pick another time"
        onAction={again}
        onOkay={again}
      />
    )
  }

  if (catalogue.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white">
        <LoaderCircle />
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white font-satoshi">
      <header className="sticky top-0 z-40 flex h-13 items-center bg-white px-4">
        <BackButton onClick={back} />
      </header>

      {services.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <h2 className="text-[20px] font-bold text-black">Nothing picked yet</h2>
          <p className="mt-1 text-sm font-medium text-[#00000080]">
            Add the services you want from the shop.
          </p>
          <Button
            type="button"
            onClick={() => router.push(shopHref)}
            className="mt-6 h-11 w-auto px-6"
          >
            See services
          </Button>
        </div>
      ) : step === 'selection' ? (
        <SelectionStep
          services={services}
          deposit={catalogue.data?.deposit}
          personLabel={canPickStaff ? personName : null}
          onChoosePerson={() => setStep('who')}
          onRemove={(id) => toggle(businessId, id)}
          onClear={() => {
            clear(businessId)
            router.push(shopHref)
          }}
          onNext={() => setStep('time')}
        />
      ) : (
        <>
          <div className="flex-1 pb-28">
            {step === 'who' ? (
              <WhoStep
                subtitle={subtitle}
                people={people.data}
                isLoading={people.isLoading}
                picked={staff}
                onPick={(key) => {
                  setStaff(key)
                  setSlot(undefined)
                }}
              />
            ) : (
              <TimeStep
                subtitle={`${subtitle}${canPickStaff ? ` · ${personName}` : ''}`}
                date={date}
                onDate={(day) => {
                  setDate(day)
                  setSlot(undefined)
                }}
                slots={slots.data}
                isLoading={slots.isLoading}
                picked={slot}
                onPick={setSlot}
              />
            )}
          </div>
          <footer className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-125 border-t border-[#F1F1F1] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {step === 'who' ? (
              <Button
                type="button"
                onClick={() => setStep('time')}
                className="h-12 w-full"
              >
                Pick a time
              </Button>
            ) : (
              <Button
                type="button"
                onClick={() => void book()}
                disabled={!slot || createBooking.isPending}
                className="h-12 w-full"
              >
                {createBooking.isPending ? 'Holding your time…' : 'Continue to deposit'}
              </Button>
            )}
          </footer>
        </>
      )}
    </div>
  )
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white" />}>
      <BookPageContent />
    </Suspense>
  )
}
