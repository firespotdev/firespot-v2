'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { Button, LoaderCircle, showNotificationToast } from '@/components/ui'
import {
  ASK_PHOTOS_MAX,
  AskQuoteScreen,
  bookingErrorMessage,
  serviceDetailsHref,
} from '@/components/bookings/customer'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useBusinessProfile } from '@/services/business-profile'
import {
  useAskQuote,
  useBookableService,
  useUploadQuotePhoto,
} from '@/services/bookings'

function AskQuotePageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const businessId = searchParams.get('businessId') || ''
  const serviceId = searchParams.get('serviceId') || ''
  const goBack = useSafeBack(serviceDetailsHref(businessId, serviceId))
  const service = useBookableService(businessId, serviceId)
  const shop = useBusinessProfile(businessId)
  const upload = useUploadQuotePhoto()
  const ask = useAskQuote()
  const [photos, setPhotos] = useState<string[]>([])

  if (service.isLoading || shop.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  if (!service.data?.quoteFirst || !shop.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col items-center justify-center bg-[#F4F6F8] px-6 text-center font-satoshi">
        <h2 className="text-[20px] font-bold text-black">Service unavailable</h2>
        <p className="mt-1 text-sm font-medium text-[#00000080]">
          This shop isn&apos;t taking quote requests for it right now.
        </p>
        <Button type="button" onClick={goBack} className="mt-6 h-11 w-auto px-6">
          Go back
        </Button>
      </div>
    )
  }

  const addPhoto = (file: File) => {
    if (photos.length >= ASK_PHOTOS_MAX) return
    upload.mutate(file, {
      onSuccess: ({ url }) => setPhotos((current) => [...current, url]),
      onError: (error) =>
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t add that photo'),
          mode: 'error',
        }),
    })
  }

  const send = (input: { startsAt: string; note: string }) =>
    ask.mutate(
      { merchantId: businessId, serviceId, photos, ...input },
      {
        onSuccess: ({ id }) => {
          showNotificationToast({
            message: `Request sent to ${shop.data?.businessName ?? 'the shop'}`,
          })
          router.replace(`/activity/bookings/${encodeURIComponent(id)}`)
        },
        onError: (error) =>
          showNotificationToast({
            message: bookingErrorMessage(error, 'Couldn’t send your request'),
            mode: 'error',
          }),
      },
    )

  return (
    <AskQuoteScreen
      businessId={businessId}
      shop={{
        name: shop.data.businessName,
        imageUrl: shop.data.businessImageUrl,
      }}
      service={service.data}
      photos={photos}
      uploading={upload.isPending}
      onAddPhoto={addPhoto}
      onRemovePhoto={(url) =>
        setPhotos((current) => current.filter((each) => each !== url))
      }
      sending={ask.isPending}
      onSend={send}
      onBack={goBack}
      onOpenService={() =>
        router.push(serviceDetailsHref(businessId, serviceId))
      }
    />
  )
}

export default function AskQuotePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#F4F6F8]" />}>
      <AskQuotePageContent />
    </Suspense>
  )
}
