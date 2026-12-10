'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { CaretRightIcon } from '@phosphor-icons/react'
import { format } from 'date-fns'
import { BackButton, Input, Label, Spinner } from '@/components/ui'
import { apiErrorBody, orderErrorMessage } from '@/components/orders/shop/order-errors'
import { useHandOver } from '@/components/orders/shop/handover/use-hand-over'
import { useSafeBack } from '@/hooks/use-safe-back'
import { cn } from '@/lib/utils'
import { useShopOrder } from '@/services/orders'

/** "That PIN doesn't match …" with the tries left, or the lock time. */
function pinError(error: unknown): string {
  const body = apiErrorBody(error)
  if (body?.lockedUntil) {
    return `Too many wrong tries. Try again after ${format(new Date(body.lockedUntil), 'h:mm a')}, or hand over without a PIN.`
  }
  if (typeof body?.triesLeft === 'number') {
    const n = body.triesLeft
    return `That PIN doesn’t match this order. ${n} ${n === 1 ? 'try' : 'tries'} left.`
  }
  return orderErrorMessage(error)
}

export default function HandOverPinPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack(`/orders/${id}`)
  const { data: order } = useShopOrder(id)
  const handOver = useHandOver(id)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const who = order?.customer.name?.split(' ')[0]
  const locked = order?.pinLockedUntil

  const submit = (value: string) =>
    handOver.mutate(
      { pin: value },
      {
        onSuccess: handOver.done,
        onError: (err) => {
          setError(pinError(err))
          setPin('')
        },
      },
    )

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white px-4 font-satoshi">
      <BackButton onClick={back} iconSize={24} className="self-start py-3.5" />
      <h1 className="pt-4 text-[20px] leading-6.5 font-bold tracking-[-0.4px]">
        Enter {who ? `${who}’s` : 'the customer’s'} PIN
      </h1>
      <p className="pt-1 text-[14px] leading-5 font-medium text-black/50">
        Use this when the QR won’t scan. Ask for the 4 digits on their order.
      </p>
      <Label htmlFor="order-pin" className="pt-6 text-[12px] leading-4 font-medium text-[#545F6C]">
        Order PIN
      </Label>
      <Input
        id="order-pin"
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={4}
        placeholder="4 digits"
        value={pin}
        disabled={handOver.isPending}
        aria-invalid={Boolean(error)}
        onChange={(event) => {
          const value = event.target.value.replace(/\D/g, '').slice(0, 4)
          setPin(value)
          setError(null)
          if (value.length === 4) submit(value)
        }}
        className={cn(
          'mt-2 h-11 rounded-lg border-[#DDDDDD] text-[14px] font-medium',
          error && 'border-transparent shadow-[0_0_0_1px_#FF002E66,0_4px_4px_0_#00000014]',
        )}
      />
      {(error || locked) && (
        <p className="pt-2 text-[12px] leading-4 font-medium text-[#FF002E]" role="alert">
          {error ?? `PIN entry is locked until ${format(new Date(locked!), 'h:mm a')}.`}
        </p>
      )}
      {handOver.isPending && (
        <div className="flex justify-center pt-6"><Spinner /></div>
      )}
      <div className="mt-auto flex flex-col items-center gap-3 py-8">
        {locked && (
          <Link
            href={`/orders/${id}/hand-over/without-pin`}
            className="text-[12px] leading-5 font-medium text-[#878F98] underline underline-offset-2"
          >
            Hand over without a PIN
          </Link>
        )}
        <Link
          href={`/orders/${id}/hand-over`}
          className="flex items-center gap-1 text-[12px] leading-5 font-medium text-[#878F98]"
        >
          <span className="underline underline-offset-2">Scan QR instead</span>
          <CaretRightIcon weight="bold" className="size-3.5" />
        </Link>
      </div>
    </div>
  )
}
