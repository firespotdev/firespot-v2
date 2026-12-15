'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { CaretRightIcon, LightningIcon, LinkSimpleIcon, XIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { readHandoverQr } from '@/components/orders/shop/handover/handover-code'
import { useHandOver } from '@/components/orders/shop/handover/use-hand-over'
import { useQrCamera, type CameraState } from '@/components/orders/shop/handover/use-qr-camera'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useShopOrder } from '@/services/orders'

const PROBLEM: Partial<Record<CameraState, string>> = {
  blocked: 'Firespot can’t use your camera. Allow camera access in your browser, then try again.',
  offline: 'No connection. Move to where you have signal, then try again.',
  unsupported: 'This browser can’t open the camera. Enter the PIN instead.',
}

/** Words that differ between handing over an order and checking in a booking. */
export interface CameraCopy {
  title: string
  /** "Scan the QR on Omotola's order to hand it over" */
  prompt: string
  notOurs: string
  otherOne: string
  withoutPin: string
}

const orderCopy = (who: string): CameraCopy => ({
  title: 'Hand over order',
  prompt: `Scan the QR on ${who}’s order to hand it over`,
  notOurs: 'That isn’t a Firespot order QR.',
  otherOne: 'This QR is for a different order. Check the order number.',
  withoutPin: 'Hand over without a PIN',
})

const readOrderQr = (raw: string) => {
  const scanned = readHandoverQr(raw)
  return scanned ? { id: scanned.orderId, token: scanned.token } : null
}

interface CameraProps {
  /** The order or booking the QR must belong to, when known. */
  orderId?: string
  /** "Omotola", for "Scan the QR on Omotola's order". */
  who: string
  /** Hands over with the token; calls fail with a message if it didn't. */
  submit: (token: string, fail: (message: string) => void) => void
  onClose: () => void
  pinHref: string
  /** The shop can hand over without a PIN; the rider's page can't. */
  withoutPinHref?: string
  /** Acts at once instead of opening a page, as check-in does. */
  onWithoutPin?: () => void
  /** Bookings word the screen their own way. Defaults to orders. */
  copy?: CameraCopy
  /** Reads the QR's link. Defaults to the order QR. */
  read?: (raw: string) => { id: string; token: string } | null
}

/** The camera view that reads the customer's order or booking QR. */
export function HandOverCamera({
  orderId,
  who,
  submit,
  onClose,
  pinHref,
  withoutPinHref,
  onWithoutPin,
  copy: given,
  read = readOrderQr,
}: CameraProps) {
  const [message, setMessage] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const copy = given ?? orderCopy(who)

  const onCode = useCallback(
    (raw: string) => {
      const scanned = read(raw)
      if (!scanned) {
        setMessage(copy.notOurs)
        return
      }
      if (orderId && scanned.id !== orderId) {
        setMessage(copy.otherOne)
        return
      }
      setChecking(true)
      submit(scanned.token, (text) => {
        setMessage(text)
        setChecking(false)
      })
    },
    [orderId, submit, read, copy.notOurs, copy.otherOne],
  )
  const { videoRef, state, torch, toggleTorch, retry } = useQrCamera(onCode, checking)
  const problem = PROBLEM[state]

  return (
    <div className="mx-auto flex h-dvh max-w-125 flex-col bg-black font-satoshi">
      <header className="flex h-13 items-center justify-between bg-white px-3">
        <Button
          type="button"
          variant="ghost"
          aria-label={torch ? 'Turn off the flash' : 'Turn on the flash'}
          onClick={() => void toggleTorch()}
          className="size-9 rounded-[19px] bg-[#F0F0F0] p-2"
        >
          <LightningIcon weight="fill" className={torch ? 'size-5 text-black' : 'size-5 text-black/60'} />
        </Button>
        <h1 className="text-[16px] leading-5 font-bold">{copy.title}</h1>
        <Button type="button" variant="ghost" aria-label="Close" onClick={onClose} className="size-9 p-0">
          <XIcon className="size-6" />
        </Button>
      </header>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          muted
          playsInline
          className="absolute inset-0 size-full object-cover"
        />
        <p
          className={
            problem
              ? 'relative mx-auto max-w-82 px-6 pt-10 text-center text-[14px] leading-4.75 font-medium text-white/60'
              : 'relative mx-auto max-w-60 pt-10 text-center text-[15px] leading-5 font-medium text-white/80'
          }
        >
          {problem ?? message ?? copy.prompt}
        </p>
        <div aria-hidden className="absolute top-1/2 left-1/2 size-[255px] -translate-x-1/2 -translate-y-1/2">
          <span className="absolute top-0 left-0 size-9 rounded-tl-[20px] border-t-4 border-l-4 border-white" />
          <span className="absolute top-0 right-0 size-9 rounded-tr-[20px] border-t-4 border-r-4 border-white" />
          <span className="absolute bottom-0 left-0 size-9 rounded-bl-[20px] border-b-4 border-l-4 border-white" />
          <span className="absolute right-0 bottom-0 size-9 rounded-br-[20px] border-r-4 border-b-4 border-white" />
        </div>
        {(state === 'blocked' || state === 'offline') && (
          <div className="absolute inset-x-0 bottom-8 flex justify-center">
            <Button type="button" onClick={retry} className="h-10 w-auto rounded-full bg-white px-6 text-black">
              Try again
            </Button>
          </div>
        )}
      </div>

      <footer className="-mt-4 relative flex flex-col items-center gap-6 rounded-t-2xl bg-white px-4 pt-6 pb-[max(env(safe-area-inset-bottom),24px)]">
        <Link
          href={pinHref}
          className="flex h-9 items-center gap-1.5 rounded-[20px] border border-black/4 bg-black/4 pr-4 pl-3.5 text-[10px] leading-3.5 font-bold tracking-[1px] text-black shadow-[0_2px_4px_0_#0000000A]"
        >
          <LinkSimpleIcon className="size-4" /> ENTER PIN INSTEAD
        </Link>
        {withoutPinHref && (
          <Link
            href={withoutPinHref}
            className="flex items-center gap-1 text-[12px] leading-5 font-medium text-[#878F98]"
          >
            <span className="underline underline-offset-2">{copy.withoutPin}</span>
            <CaretRightIcon weight="bold" className="size-3.5" />
          </Link>
        )}
        {onWithoutPin && (
          <Button
            type="button"
            variant="ghost"
            disabled={checking}
            onClick={onWithoutPin}
            className="flex h-auto w-auto items-center gap-1 p-0 text-[12px] leading-5 font-medium text-[#878F98] hover:bg-transparent hover:text-[#878F98]"
          >
            <span className="underline underline-offset-2">{copy.withoutPin}</span>
            <CaretRightIcon weight="bold" className="size-3.5" />
          </Button>
        )}
      </footer>
    </div>
  )
}

/** The shop's scanner on its order. */
export function HandOverScanner({ id }: { id: string }) {
  const close = useSafeBack(`/orders/${id}`)
  const { data: order } = useShopOrder(id)
  const handOver = useHandOver(id)
  const submit = useCallback(
    (token: string, fail: (message: string) => void) =>
      handOver.mutate(
        { token },
        { onSuccess: handOver.done, onError: (error) => fail(orderErrorMessage(error)) },
      ),
    [handOver],
  )
  return (
    <HandOverCamera
      orderId={id}
      who={order?.customer.name?.split(' ')[0] ?? 'the customer'}
      submit={submit}
      onClose={close}
      pinHref={`/orders/${id}/hand-over/pin`}
      withoutPinHref={`/orders/${id}/hand-over/without-pin`}
    />
  )
}
