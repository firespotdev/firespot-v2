'use client'

import { useState } from 'react'
import { ArrowLeftIcon, CaretRightIcon, MopedIcon, XIcon } from '@phosphor-icons/react'
import {
  Button,
  ContactCardIcon,
  Input,
  Label,
  PhoneInput,
  Spinner,
  showNotificationToast,
} from '@/components/ui'
import { getMerchantInviteUrl, useMerchantReferralCode } from '@/services/merchant-referrals'
import { useAddDeliveryRider } from '@/services/orders'
import { useUserProfile } from '@/services/users'
import { orderErrorMessage } from '../order-errors'

interface Props {
  /** Runs with the new rider's id once saved. */
  onAdded?: (riderId: string) => void
  /** Back to the sheet this was opened from. */
  onBack?: () => void
  closeDrawer: () => void
}

/** 0802 345 6789 → +2348023456789; null if it isn't a full number. */
export function toInternational(local: string): string | null {
  const digits = local.replace(/\D/g, '').replace(/^0/, '')
  return digits.length === 10 ? `+234${digits}` : null
}

/** Lets the shop send the Firespot sign-up link itself, e.g. on WhatsApp. */
function useShareInvite() {
  const { data: profile } = useUserProfile()
  const { data: codeData } = useMerchantReferralCode(true)
  const code = codeData?.referralCode
  const share = async () => {
    if (!code) return
    const url = getMerchantInviteUrl(code)
    const text = `${profile?.businessName || 'A shop you deliver for'} saved you as a delivery rider on Firespot.`
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join Firespot', text, url })
        return
      }
      await navigator.clipboard.writeText(url)
      showNotificationToast({ message: 'Invitation link copied', mode: 'success' })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      showNotificationToast({ message: 'Could not share the invitation link.', mode: 'error' })
    }
  }
  return { share, ready: Boolean(code) }
}

/** Add new delivery rider: a name and a phone number, saved for the shop. */
export function AddRiderDrawer({ onAdded, onBack, closeDrawer }: Props) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const add = useAddDeliveryRider()
  const invite = useShareInvite()
  const international = toInternational(phone)
  const ready = name.trim().length >= 2 && Boolean(international)

  const save = () => {
    if (!international) return
    add.mutate(
      { name: name.trim(), phone: international },
      {
        onSuccess: (rider) => {
          closeDrawer()
          onAdded?.(rider.id)
        },
        onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
      },
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-125 flex-col px-4 pb-4 font-satoshi">
      <div className={`flex py-2 ${onBack ? 'justify-between' : 'justify-end'}`}>
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            aria-label="Back"
            onClick={onBack}
            className="size-9 rounded-full p-0"
          >
            <ArrowLeftIcon className="size-6 text-black" />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          aria-label="Close"
          onClick={closeDrawer}
          className="size-9 rounded-full p-0"
        >
          <XIcon className="size-6 text-black" />
        </Button>
      </div>

      <div className="flex flex-col items-center text-center">
        <ContactCardIcon className="mb-4">
          <MopedIcon weight="fill" className="size-7.5 text-white" />
        </ContactCardIcon>
        <h2 className="mb-1 text-[20px] font-bold -tracking-[0.4px] text-black">
          Add new delivery rider
        </h2>
        <p className="mb-6 text-sm leading-normal font-medium text-[#00000080]">
          Your contact would get a link on this phone number to continue to their firespot profile.
        </p>

        <div className="w-full text-left">
          <Label>Contact information</Label>
          <div className="flex flex-col rounded-[8px] bg-white">
            <Input
              type="text"
              placeholder="Rider’s name"
              aria-label="Rider’s name"
              value={name}
              maxLength={60}
              autoComplete="name"
              onChange={(event) => setName(event.target.value)}
              className="h-12 w-full rounded-none rounded-t-[8px] border-b-[0.5px] border-[#0000001A] font-medium"
            />
            <PhoneInput
              className="w-full"
              inputClassName="w-full font-medium h-12 border-[#0000001A] border-t-[0.5px] rounded-none rounded-b-[8px] focus-visible:z-10 focus-visible:relative"
              value={phone}
              onChange={setPhone}
            />
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          onClick={() => void invite.share()}
          disabled={!invite.ready}
          className="mt-5 h-auto gap-1 p-0 text-sm font-medium text-[#6B7280] hover:bg-transparent"
        >
          <span className="underline underline-offset-4">Share invitation link instead</span>
          <CaretRightIcon weight="bold" className="size-3.5" />
        </Button>

        <Button
          type="button"
          onClick={save}
          disabled={!ready || add.isPending}
          className="mt-6 active:scale-[0.98]"
        >
          {add.isPending ? <Spinner /> : 'Continue'}
        </Button>
      </div>
    </div>
  )
}
