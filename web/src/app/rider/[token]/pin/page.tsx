'use client'

import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { PinEntry } from '@/components/orders/shop/handover/pin-entry'
import { useRiderHandOver, useRiderLink } from '@/services/orders'

/** The rider types the customer's 4-digit PIN when the QR won't scan. */
export default function RiderPinPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const { data: view } = useRiderLink(token)
  const handOver = useRiderHandOver(token)
  const back = () => router.replace(`/rider/${token}`)
  return (
    <PinEntry
      who={view?.customer?.name?.split(' ')[0]}
      pending={handOver.isPending}
      submit={(pin, fail) => handOver.mutate({ pin }, { onSuccess: back, onError: fail })}
      onBack={back}
      scanHref={`/rider/${token}/scan`}
    />
  )
}
