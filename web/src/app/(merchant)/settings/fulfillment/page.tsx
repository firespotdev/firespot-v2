'use client'

import { ReactNode, useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import {
  CalendarDotsIcon,
  HouseIcon,
  MapPinAreaIcon,
  TruckIcon,
} from '@phosphor-icons/react'
import {
  BackButton,
  Button,
  LoaderCircle,
  Spinner,
  showNotificationToast,
} from '@/components/ui'
import { SetupFooter } from '@/components/orders/setup/setup-footer'
import { ToggleOptionCard } from '@/components/orders/setup/toggle-option-card'
import { useSetupStepBack } from '@/hooks/use-setup-step-back'
import type { ShopFulfillment } from '@/services/auth/interface'
import { useUpdateFulfillment } from '@/services/shop'
import { useUserProfile } from '@/services/users'
import type { UserProfile } from '@/services/users'

const OPTIONS: Array<{
  key: keyof ShopFulfillment
  title: string
  subtitle: string
  icon: ReactNode
  bg: string
}> = [
  {
    key: 'walkIn',
    title: 'Walk in',
    subtitle: 'They come to me',
    icon: (
      <MapPinAreaIcon
        size={24}
        weight="fill"
        color="white"
        className="size-6"
      />
    ),
    bg: '#24C166',
  },
  {
    key: 'reservations',
    title: 'Reservations',
    subtitle: 'They book ahead',
    icon: (
      <CalendarDotsIcon
        size={24}
        weight="fill"
        color="white"
        className="size-6"
      />
    ),
    bg: '#FF2D55',
  },
  {
    key: 'homeService',
    title: 'Home service',
    subtitle: 'Services, repairs, installations',
    icon: (
      <HouseIcon size={24} weight="fill" color="white" className="size-6" />
    ),
    bg: '#FF8D28',
  },
  {
    key: 'delivery',
    title: 'Delivery',
    subtitle: 'By myself or with 3rd-party services',
    icon: (
      <TruckIcon size={24} weight="fill" color="white" className="size-6" />
    ),
    bg: '#0075FF',
  },
]

function FulfillmentSettingsForm({ profile }: { profile: UserProfile }) {
  const router = useRouter()
  const handleBack = useSetupStepBack()
  const update = useUpdateFulfillment()
  const [flags, setFlags] = useState<ShopFulfillment>(
    profile?.fulfillment ?? {},
  )

  const toggle = (key: keyof ShopFulfillment, value: boolean) =>
    setFlags((prev) => ({ ...prev, [key]: value }))

  const hasOption = Object.values(flags).some(Boolean)

  // Delivery goes on to choose pickup, own delivery and couriers.
  const handleContinue = () => {
    update.mutate(flags, {
      onSuccess: () =>
        flags.delivery
          ? router.push(
              `/settings/fulfillment/delivery${window.location.search}`,
            )
          : handleBack(),
      onError: () =>
        showNotificationToast({ message: 'Could not save. Try again.' }),
    })
  }

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <BackButton
          onClick={handleBack}
          iconSize={24}
          className="self-start px-3 py-3.5"
        />

        <div className="flex flex-1 flex-col gap-6 px-4 py-1">
          <div className="flex flex-col gap-0.5">
            <p className="text-[14px] leading-5 font-medium text-black/50">
              Fulfilment
            </p>
            <h1 className="text-[20px] leading-[26px] font-bold tracking-[-0.4px] text-black">
              How customers get your items/services
            </h1>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[12px] leading-4 font-medium text-[#545F6C]">
              Toggle all that apply
            </p>
            {OPTIONS.map(({ key, title, subtitle, icon, bg }) => (
              <ToggleOptionCard
                key={key}
                icon={icon}
                iconBg={bg}
                title={title}
                subtitle={subtitle}
                checked={flags[key] === true}
                onCheckedChange={(value) => toggle(key, value)}
              />
            ))}
          </div>
        </div>

        <SetupFooter>
          <Button
            onClick={handleContinue}
            disabled={!hasOption || update.isPending}
            className="h-12 w-full rounded-[48px] text-[16px] font-bold"
          >
            {update.isPending ? <Spinner /> : 'Save and continue'}
          </Button>
        </SetupFooter>
      </div>
    </div>
  )
}

// The form copies saved values into its fields once, so it waits for the
// profile; otherwise a refresh or direct visit opens with empty fields.
export default function FulfillmentSettingsPage() {
  const { data: profile } = useUserProfile()

  if (!profile) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F5F6F8]">
        <LoaderCircle innerBg="#F5F6F8" />
      </div>
    )
  }

  return <FulfillmentSettingsForm profile={profile} />
}
