'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { CameraIcon, CheckCircleIcon, CheckIcon } from '@phosphor-icons/react'
import { Button, Input, Label, Spinner, showNotificationToast } from '@/components/ui'
import { SheetHeader } from '@/components/orders/shop/drawers/sheet-header'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { useHandOver } from '@/components/orders/shop/handover/use-hand-over'
import { useSafeBack } from '@/hooks/use-safe-back'
import { ShopOrdersApi, useShopOrderAction, type NoPinReason } from '@/services/orders'

const REASONS: Array<{ value: NoPinReason; label: string }> = [
  { value: 'cant_show_code', label: 'Customer can’t show the QR or PIN' },
  { value: 'someone_else_collecting', label: 'Someone is collecting for them' },
  { value: 'phone_off', label: 'Customer’s phone is off' },
  { value: 'refused', label: 'Customer refused to give it' },
  { value: 'other', label: 'Other' },
]

const MAX_PHOTO_BYTES = 8 * 1024 * 1024

export default function HandOverWithoutPinPage() {
  const { id } = useParams<{ id: string }>()
  const back = useSafeBack(`/orders/${id}`)
  const { done } = useHandOver(id)
  const [reason, setReason] = useState<NoPinReason | null>(null)
  const [step, setStep] = useState<'reason' | 'details'>('reason')
  const [collectorName, setCollectorName] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const submit = useShopOrderAction(() =>
    ShopOrdersApi.handOverWithoutPin(id, {
      reason: reason!,
      collectorName: collectorName.trim(),
      photo: photo!,
    }),
  )
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const pickPhoto = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > MAX_PHOTO_BYTES) {
      showNotificationToast({ message: 'Choose a photo under 8 MB' })
      return
    }
    setPhoto(file)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-[#F4F6F8] px-3 font-satoshi">
      <SheetHeader
        title="Hand over without a PIN"
        onBack={step === 'details' ? () => setStep('reason') : back}
        onClose={back}
      />

      {step === 'reason' ? (
        <>
          <div className="flex flex-col divide-y divide-[#EBEBEB] overflow-hidden rounded-xl border border-[#F4F6F8] bg-white shadow-[0_4px_8px_0_#0000000A]">
            {REASONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                onClick={() => setReason(option.value)}
                aria-pressed={reason === option.value}
                className="flex h-15 justify-between rounded-none px-4 text-left text-[14px] leading-4.75 font-bold text-[#0F172A] hover:bg-white"
              >
                {option.label}
                {reason === option.value && (
                  <CheckIcon weight="bold" className="size-5 text-[#24C166]" />
                )}
              </Button>
            ))}
          </div>
          <p className="mt-3 rounded-lg bg-[#F1F1F1] px-3 py-2.5 text-[13px] leading-4.5 font-medium text-[#6B7280]">
            Next you’ll add the collector’s name and a photo of the handover.
          </p>
          <p className="mt-3 rounded-lg bg-[#F1F1F1] px-3 py-2.5 text-[13px] leading-4.5 font-medium text-[#FF002E]">
            Orders handed over without a scan or PIN can’t be protected in a dispute.
          </p>
          <div className="flex flex-col items-center gap-6 pt-6 pb-8">
            <Button
              type="button"
              disabled={!reason}
              onClick={() => setStep('details')}
              className="h-10 rounded-[40px] text-[14px] font-bold"
            >
              Continue
            </Button>
            <p className="text-[14px] leading-5 font-bold text-black/50">
              Have the PIN?{' '}
              <Link
                href={`/orders/${id}/hand-over/pin`}
                className="bg-linear-to-r from-[#D72483] to-[#FB5012] bg-clip-text text-transparent"
              >
                Enter it instead
              </Link>
            </p>
          </div>
        </>
      ) : (
        <>
          <Label htmlFor="collector-name" className="pt-2">Collector’s name</Label>
          <Input
            id="collector-name"
            value={collectorName}
            maxLength={60}
            onChange={(event) => setCollectorName(event.target.value)}
            placeholder="Who is taking the order?"
            className="mt-1.5 bg-white"
          />
          <Label className="pt-5">Photo of the handover</Label>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => pickPhoto(event.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => fileRef.current?.click()}
            className="relative mt-1.5 flex h-44 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-dashed bg-white text-black/60"
          >
            {preview ? (
              <>
                <Image src={preview} alt="Handover photo" fill unoptimized className="object-cover" />
                <span className="relative flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-[13px]">
                  <CheckCircleIcon weight="fill" className="size-4 text-[#24C166]" /> Retake
                </span>
              </>
            ) : (
              <>
                <CameraIcon className="size-7" /> Take a photo
              </>
            )}
          </Button>
          <div className="mt-auto py-8">
            <Button
              type="button"
              disabled={collectorName.trim().length < 2 || !photo || submit.isPending}
              onClick={() =>
                submit.mutate(undefined, {
                  onSuccess: done,
                  onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
                })
              }
              className="h-10 rounded-[40px] text-[14px] font-bold"
            >
              {submit.isPending ? <Spinner /> : 'Hand over'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
