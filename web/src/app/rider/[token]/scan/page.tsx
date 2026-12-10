'use client'

import { useCallback } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { HandOverCamera } from '@/components/orders/shop/handover/hand-over-scanner'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { useRiderHandOver, useRiderLink } from '@/services/orders'

/** The rider scans the customer's order QR at the door. */
export default function RiderScanPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const { data: view } = useRiderLink(token)
  const handOver = useRiderHandOver(token)
  const back = useCallback(() => router.replace(`/rider/${token}`), [router, token])
  const submit = useCallback(
    (qr: string, fail: (message: string) => void) =>
      handOver.mutate(
        { token: qr },
        { onSuccess: back, onError: (error) => fail(orderErrorMessage(error)) },
      ),
    [handOver, back],
  )
  return (
    <HandOverCamera
      orderId={view?.orderId}
      who={view?.customer?.name?.split(' ')[0] ?? 'the customer'}
      submit={submit}
      onClose={back}
      pinHref={`/rider/${token}/pin`}
    />
  )
}
