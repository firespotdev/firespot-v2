'use client'

import Link from 'next/link'
import { useRouter } from '@bprogress/next/app'
import { XIcon } from '@phosphor-icons/react'
import { Button, Spinner } from '@/components/ui'
import { useShopOrder } from '@/services/orders'
import { canHandOver } from '../order-handover-section'
import { orderErrorMessage } from '../order-errors'
import { itemsLabel, ngn } from '../order-format'
import { useHandOver } from './use-hand-over'

interface HandOverFromLinkProps {
  id: string
  code: string
}

/** Opened from the customer's QR with the phone camera: confirm, then close. */
export function HandOverFromLink({ id, code }: HandOverFromLinkProps) {
  const router = useRouter()
  const { data: order, isLoading, error } = useShopOrder(id)
  const handOver = useHandOver(id)
  const close = () => router.replace(`/orders/${id}`)

  let body: React.ReactNode
  if (isLoading) {
    body = <div className="flex justify-center pt-16"><Spinner /></div>
  } else if (error || !order) {
    body = (
      <p className="pt-10 text-center text-[15px] text-black/60">
        This order isn’t from your shop, or it no longer exists.
      </p>
    )
  } else {
    const who = order.customer.name ?? 'the customer'
    const ready = canHandOver(order)
    body = (
      <>
        <h1 className="pt-6 text-[22px] leading-7 font-bold">
          {ready ? `Hand over ${who}’s order?` : `Order ${order.number}`}
        </h1>
        <p className="pt-1 text-[15px] leading-5 text-black/50">
          {order.number} · {itemsLabel(order.itemCount)} · {ngn(order.total)}
        </p>
        {!ready && (
          <p className="mt-5 rounded-xl bg-[#F5F6F8] p-3 text-[14px] leading-5">
            {order.status === 'completed'
              ? 'This order has already been handed over.'
              : 'This order isn’t ready to hand over yet.'}
          </p>
        )}
        {handOver.error && (
          <p className="pt-4 text-[13px] leading-5 text-[#E5484D]" role="alert">
            {orderErrorMessage(handOver.error)}
          </p>
        )}
        <div className="mt-auto flex flex-col items-center gap-4 py-8">
          {ready ? (
            <Button
              type="button"
              disabled={handOver.isPending}
              onClick={() => handOver.mutate({ token: code }, { onSuccess: handOver.done })}
              className="h-12 rounded-full text-[16px] font-bold"
            >
              {handOver.isPending ? <Spinner /> : 'Hand over'}
            </Button>
          ) : (
            <Link href={`/orders/${id}`} className="text-[15px] font-bold underline">
              View order
            </Link>
          )}
        </div>
      </>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white px-4 font-satoshi">
      <Button
        type="button"
        variant="ghost"
        aria-label="Close"
        onClick={close}
        className="size-10 self-end p-0"
      >
        <XIcon className="size-6" />
      </Button>
      {body}
    </div>
  )
}
