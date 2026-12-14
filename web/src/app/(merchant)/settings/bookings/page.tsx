'use client'

import { useEffect } from 'react'
import { useRouter } from '@bprogress/next/app'
import { Plus } from 'lucide-react'
import { CalendarDotsIcon } from '@phosphor-icons/react'
import {
  AppCard,
  Button,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import { ServiceList } from '@/components/bookings/service-list'
import { ShopSetupScreen } from '@/components/shop/shop-setup-screen'
import { useSetupStepBack } from '@/hooks/use-setup-step-back'
import type {
  ActiveHoursSetup,
  AppointmentAndReservation,
} from '@/services/auth/interface'
import { useDrawerStore } from '@/services/drawer'
import { usePlanCatalog } from '@/services/merchant-plans'
import { useProducts } from '@/services/products/hooks'
import type { Product } from '@/services/products/productsApi'
import { useUpdateActiveHours } from '@/services/shop'
import { useUserProfile } from '@/services/users'

/** A first appointment setup, with bookable hours copied from opening hours. */
function firstAppointmentSetup(
  hours: ActiveHoursSetup,
): AppointmentAndReservation {
  return {
    bookingType: 'APPOINTMENT',
    bookableHours: {
      days: hours.openingHours.days.map((day) => ({ ...day })),
    },
    capacity: { customersAtOnce: 1 },
    instantConfirmation: false,
    freeCancellations: true,
    deposit: { amount: 25, depositType: 'PERCENTAGE' },
    freeCancellationHours: 24,
  }
}

const errorMessage = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } }).response?.data
    ?.message || 'Could not save bookings. Try again.'

function OpeningHoursFirst({ onOpen }: { onOpen: () => void }) {
  return (
    <AppCard rounded="12" padding="md" className="mt-6 flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EB445A] text-white">
        <CalendarDotsIcon weight="fill" className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-[#111827]">
          Set opening hours first
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-[#64748B]">
          Bookable times start from them.
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        onClick={onOpen}
        className="h-9 w-auto rounded-full px-4 text-[12px] font-bold"
      >
        Set hours
      </Button>
    </AppCard>
  )
}

export default function BookingsSetupPage() {
  const router = useRouter()
  const handleBack = useSetupStepBack()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: profile } = useUserProfile()
  const { data: catalog, isLoading: planLoading } = usePlanCatalog()
  const services = useProducts({ kind: 'SERVICE' })
  const update = useUpdateActiveHours()
  const tier = catalog?.current.effectiveTier
  const hasAccess = tier === 'PRO' || tier === 'PROMAX'

  useEffect(() => {
    if (!planLoading && catalog && !hasAccess) router.replace('/plans')
  }, [catalog, hasAccess, planLoading, router])

  if (planLoading || !profile || !hasAccess) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F5F6F8]">
        <LoaderCircle />
      </div>
    )
  }

  const hours = profile.activeHoursSetup
  const serviceList = services.data ?? []

  const openServiceForm = (service?: Product) =>
    openDrawer({
      type: 'add-product',
      props: service ? { product: service } : { kind: 'SERVICE' },
    })

  const saveBookings = async (
    appointment: AppointmentAndReservation,
  ): Promise<boolean> => {
    if (!hours) return false
    try {
      await update.mutateAsync({
        openingHours: hours.openingHours,
        appointmentAndReservation: appointment,
      })
      showNotificationToast({ message: 'Bookings set up', mode: 'success' })
      router.replace('/shop-setup')
      return true
    } catch (error: unknown) {
      showNotificationToast({ message: errorMessage(error), mode: 'error' })
      return false
    }
  }

  const handleContinue = () => {
    if (!hours) return
    const saved = hours.appointmentAndReservation
    openDrawer({
      type: 'active-hours-booking',
      props: {
        initialValue:
          saved?.bookingType === 'APPOINTMENT'
            ? saved
            : firstAppointmentSetup(hours),
        onComplete: saveBookings,
      },
    })
  }

  return (
    <ShopSetupScreen
      eyebrow="Set up bookings"
      title="What can customers book?"
      onBack={handleBack}
      onContinue={handleContinue}
      disabled={!hours || serviceList.length === 0}
      pending={update.isPending}
    >
      {!hours && (
        <OpeningHoursFirst
          onOpen={() => router.push('/settings/active-hours')}
        />
      )}

      <div className="mt-6">
        {services.isLoading ? (
          <div className="flex justify-center py-10">
            <LoaderCircle />
          </div>
        ) : serviceList.length ? (
          <ServiceList services={serviceList} onEdit={openServiceForm} />
        ) : (
          <p className="rounded-[12px] bg-[#E5E7EB80] px-4 py-3 text-[13px] font-medium leading-[130%] text-[#64748B]">
            Add the services people book, like a haircut or a manicure, with
            how long each takes and its price.
          </p>
        )}
      </div>

      <Button
        type="button"
        variant="secondary"
        onClick={() => openServiceForm()}
        className="mx-auto mt-6 flex h-11 w-auto items-center gap-2 rounded-full bg-[#EEEEEE] px-5 text-[12px] font-bold tracking-[1px] text-black"
      >
        <Plus className="size-4" />
        ADD SERVICE
      </Button>
    </ShopSetupScreen>
  )
}
