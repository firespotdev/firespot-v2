'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CaretRightIcon } from '@phosphor-icons/react'
import { format } from 'date-fns'
import { BackButton, Button, Input, Label, Spinner } from '@/components/ui'
import { apiErrorBody, orderErrorMessage } from '@/components/orders/shop/order-errors'
import { cn } from '@/lib/utils'

/** "That PIN doesn't match …" with the tries left, or the lock time. */
export function pinError(
  error: unknown,
  orElse: string,
  noun: 'order' | 'booking' = 'order',
): string {
  const body = apiErrorBody(error)
  if (body?.lockedUntil) {
    return `Too many wrong tries. Try again after ${format(new Date(body.lockedUntil), 'h:mm a')}, or ${orElse}.`
  }
  if (typeof body?.triesLeft === 'number') {
    const n = body.triesLeft
    return `That PIN doesn’t match this ${noun}. ${n} ${n === 1 ? 'try' : 'tries'} left.`
  }
  return orderErrorMessage(error)
}

interface PinEntryProps {
  /** "Omotola", for "Enter Omotola's PIN". */
  who?: string
  /** When the order's PIN entry unlocks, if it is locked. */
  lockedUntil?: string
  pending: boolean
  /** Hands over with the PIN; calls fail with the error if it didn't. */
  submit: (pin: string, fail: (error: unknown) => void) => void
  onBack: () => void
  scanHref: string
  /** The shop can hand over without a PIN; the rider's page can't. */
  withoutPinHref?: string
  /** Acts at once instead of opening a page, as check-in does. */
  onWithoutPin?: () => void
  /** What the PIN is on. Defaults to an order. */
  noun?: 'order' | 'booking'
}

/** The 4-digit PIN fallback for when the QR won't scan. */
export function PinEntry({
  who,
  lockedUntil,
  pending,
  submit: send,
  onBack,
  scanHref,
  withoutPinHref,
  onWithoutPin,
  noun = 'order',
}: PinEntryProps) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const locked = lockedUntil
  const withoutPin = noun === 'booking' ? 'Check in without a PIN' : 'Hand over without a PIN'
  const canSkipPin = Boolean(withoutPinHref || onWithoutPin)

  const submit = (value: string) =>
    send(value, (err) => {
      setError(pinError(err, canSkipPin ? withoutPin.toLowerCase() : 'call the shop', noun))
      setPin('')
    })

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white px-4 font-satoshi">
      <BackButton onClick={onBack} iconSize={24} className="self-start py-3.5" />
      <h1 className="pt-4 text-[20px] leading-6.5 font-bold tracking-[-0.4px]">
        Enter {who ? `${who}’s` : 'the customer’s'} PIN
      </h1>
      <p className="pt-1 text-[14px] leading-5 font-medium text-black/50">
        Use this when the QR won’t scan. Ask for the 4 digits on their {noun}.
      </p>
      <Label htmlFor="order-pin" className="pt-6 text-[12px] leading-4 font-medium text-[#545F6C]">
        {noun === 'booking' ? 'Booking PIN' : 'Order PIN'}
      </Label>
      <Input
        id="order-pin"
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={4}
        placeholder="4 digits"
        value={pin}
        disabled={pending}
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
      {pending && (
        <div className="flex justify-center pt-6"><Spinner /></div>
      )}
      <div className="mt-auto flex flex-col items-center gap-3 py-8">
        {locked && withoutPinHref && (
          <Link
            href={withoutPinHref}
            className="text-[12px] leading-5 font-medium text-[#878F98] underline underline-offset-2"
          >
            {withoutPin}
          </Link>
        )}
        {locked && onWithoutPin && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={onWithoutPin}
            className="h-auto w-auto p-0 text-[12px] leading-5 font-medium text-[#878F98] underline underline-offset-2 hover:bg-transparent hover:text-[#878F98]"
          >
            {withoutPin}
          </Button>
        )}
        <Link
          href={scanHref}
          className="flex items-center gap-1 text-[12px] leading-5 font-medium text-[#878F98]"
        >
          <span className="underline underline-offset-2">Scan QR instead</span>
          <CaretRightIcon weight="bold" className="size-3.5" />
        </Link>
      </div>
    </div>
  )
}
