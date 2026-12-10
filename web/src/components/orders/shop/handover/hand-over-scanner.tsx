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

/** The camera view that reads the customer's order QR. */
export function HandOverScanner({ id }: { id: string }) {
  const close = useSafeBack(`/orders/${id}`)
  const { data: order } = useShopOrder(id)
  const handOver = useHandOver(id)
  const [message, setMessage] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  const onCode = useCallback(
    (raw: string) => {
      const scanned = readHandoverQr(raw)
      if (!scanned) {
        setMessage('That isn’t a Firespot order QR.')
        return
      }
      if (scanned.orderId !== id) {
        setMessage('This QR is for a different order. Check the order number.')
        return
      }
      const { token } = scanned
      setChecking(true)
      handOver.mutate(
        { token },
        {
          onSuccess: handOver.done,
          onError: (error) => {
            setMessage(orderErrorMessage(error))
            setChecking(false)
          },
        },
      )
    },
    [handOver, id],
  )
  const { videoRef, state, torch, toggleTorch, retry } = useQrCamera(onCode, checking)
  const problem = PROBLEM[state]
  const who = order?.customer.name?.split(' ')[0] ?? 'the customer'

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
        <h1 className="text-[16px] leading-5 font-bold">Hand over order</h1>
        <Button type="button" variant="ghost" aria-label="Close" onClick={close} className="size-9 p-0">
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
          {problem ?? message ?? `Scan the QR on ${who}’s order to hand it over`}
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
          href={`/orders/${id}/hand-over/pin`}
          className="flex h-9 items-center gap-1.5 rounded-[20px] border border-black/4 bg-black/4 pr-4 pl-3.5 text-[10px] leading-3.5 font-bold tracking-[1px] text-black shadow-[0_2px_4px_0_#0000000A]"
        >
          <LinkSimpleIcon className="size-4" /> ENTER PIN INSTEAD
        </Link>
        <Link
          href={`/orders/${id}/hand-over/without-pin`}
          className="flex items-center gap-1 text-[12px] leading-5 font-medium text-[#878F98]"
        >
          <span className="underline underline-offset-2">Hand over without a PIN</span>
          <CaretRightIcon weight="bold" className="size-3.5" />
        </Link>
      </footer>
    </div>
  )
}
