'use client'

import { useParams } from 'next/navigation'
import { PinEntry } from '@/components/orders/shop/handover/pin-entry'
import { useHandOver } from '@/components/orders/shop/handover/use-hand-over'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useShopOrder } from '@/services/orders'

export default function HandOverPinPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack(`/orders/${id}`)
  const { data: order } = useShopOrder(id)
  const handOver = useHandOver(id)
  return (
    <PinEntry
      who={order?.customer.name?.split(' ')[0]}
      lockedUntil={order?.pinLockedUntil}
      pending={handOver.isPending}
      submit={(pin, fail) => handOver.mutate({ pin }, { onSuccess: handOver.done, onError: fail })}
      onBack={back}
      scanHref={`/orders/${id}/hand-over`}
      withoutPinHref={`/orders/${id}/hand-over/without-pin`}
    />
  )
}
