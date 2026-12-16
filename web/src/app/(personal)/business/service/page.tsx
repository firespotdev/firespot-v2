'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { BackButton, Button, LoaderCircle } from '@/components/ui'
import {
  ServiceDetails,
  bookHref,
  quoteHref,
} from '@/components/bookings/customer'
import { useSafeBack } from '@/hooks/use-safe-back'
import {
  useBookableService,
  useBookingSelection,
  useBookingSelectionStore,
} from '@/services/bookings'
import { useRouter } from '@bprogress/next/app'

function ServicePageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get('businessId') || ''
  const serviceId = searchParams.get('serviceId') || ''
  const shopHref = `/business?businessId=${encodeURIComponent(businessId)}&tab=services`
  const goBack = useSafeBack(businessId ? shopHref : '/home')
  const { data: service, isLoading, isError } = useBookableService(
    businessId,
    serviceId,
  )
  const picked = useBookingSelection(businessId)
  const toggle = useBookingSelectionStore((state) => state.toggle)
  const isPicked = picked.includes(serviceId)

  return (
    <div className="mx-auto min-h-dvh max-w-125 bg-white font-satoshi">
      <header className="sticky top-0 z-40 flex h-13 items-center justify-between bg-white px-4">
        <BackButton onClick={goBack} />
        <h1 className="text-[16px] font-bold text-black">Service details</h1>
        {picked.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(bookHref(businessId))}
            className="h-9 w-auto px-2 text-[14px] font-bold"
          >
            Book ({picked.length})
          </Button>
        ) : (
          <span className="size-9" />
        )}
      </header>

      {isLoading ? (
        <div className="flex min-h-[60dvh] items-center justify-center">
          <LoaderCircle />
        </div>
      ) : isError || !service ? (
        <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
          <h2 className="text-[20px] font-bold text-black">
            Service unavailable
          </h2>
          <p className="mt-1 text-sm font-medium text-[#00000080]">
            This shop isn&apos;t taking bookings for it right now.
          </p>
          <Button type="button" onClick={goBack} className="mt-6 h-11 w-auto px-6">
            Go back
          </Button>
        </div>
      ) : (
        <ServiceDetails
          service={service}
          picked={isPicked}
          onToggle={() => {
            toggle(businessId, serviceId)
            if (!isPicked) router.push(shopHref)
          }}
          onAsk={() => router.push(quoteHref(businessId, serviceId))}
        />
      )}
    </div>
  )
}

export default function ServicePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-white" />}>
      <ServicePageContent />
    </Suspense>
  )
}
