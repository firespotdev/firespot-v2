'use client'

import { useState } from 'react'
import { useRouter } from '@bprogress/next/app'
import { BoxArrowUpIcon, ShieldIcon } from '@phosphor-icons/react'
import {
  BackButton,
  Button,
  LoaderCircle,
  Spinner,
  showNotificationToast,
} from '@/components/ui'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useSetupStepBack } from '@/hooks/use-setup-step-back'
import { useDrawerStore } from '@/services/drawer'
import {
  useOrderSettings,
  useUpdateOrderSettings,
  type OrderSettings,
} from '@/services/orders'
import { FulfilmentOptionRows } from './fulfilment-option-rows'
import { SetupFooter } from './setup-footer'
import { ToggleOptionCard } from './toggle-option-card'

type Switches = Pick<
  OrderSettings,
  'storePickup' | 'selfDelivery' | 'courierDelivery'
>

const PREFERENCES: Array<{
  key: keyof Switches
  title: string
  subtitle: string
  bg: string
  icon: React.ReactNode
}> = [
  {
    key: 'storePickup',
    title: 'Store pickup',
    subtitle: 'Allow walk-in customers',
    bg: '#33A061',
    icon: (
      <BoxArrowUpIcon
        size={24}
        weight="fill"
        color="white"
        className="size-6"
      />
    ),
  },
  {
    key: 'selfDelivery',
    title: 'Self-fulfillment',
    subtitle: 'Deliver to customers myself',
    bg: '#0075FF',
    icon: (
      <BoxArrowUpIcon
        size={24}
        weight="fill"
        color="white"
        className="size-6"
      />
    ),
  },
  {
    key: 'courierDelivery',
    title: 'Delivery handled for me',
    subtitle: 'Powered by Terminal Africa',
    bg: '#2B2B2B',
    icon: (
      <ShieldIcon size={24} weight="fill" color="#F7931E" className="size-6" />
    ),
  },
]

function PickupDeliveryForm({ settings }: { settings: OrderSettings }) {
  const router = useRouter()
  const back = useSafeBack('/settings/fulfillment')
  const finish = useSetupStepBack()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const update = useUpdateOrderSettings()
  const [switches, setSwitches] = useState<Switches>({
    storePickup: settings.storePickup,
    selfDelivery: settings.selfDelivery,
    courierDelivery: settings.courierDelivery,
  })

  // Saves the switches, then goes on; leaving for a row keeps them too.
  const saveThen = (next: () => void) =>
    update.mutate(switches, {
      onSuccess: next,
      onError: () =>
        showNotificationToast({ message: 'Could not save. Try again.' }),
    })

  const handleContinue = () =>
    saveThen(() =>
      openDrawer({ type: 'order-rules', props: { onDone: finish } }),
    )

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <BackButton
          onClick={back}
          iconSize={24}
          className="self-start px-3 py-3.5"
        />

        <div className="flex flex-1 flex-col gap-6 px-4 py-1">
          <div className="flex flex-col gap-0.5">
            <p className="text-[14px] leading-5 font-medium text-black/50">
              Setup fulfillment
            </p>
            <h1 className="text-[20px] leading-[26px] font-bold tracking-[-0.4px] text-black">
              Pickup and Delivery
            </h1>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-[12px] leading-4 font-medium text-[#545F6C]">
              Preferences
            </p>
            {PREFERENCES.map(({ key, title, subtitle, bg, icon }) => (
              <ToggleOptionCard
                key={key}
                icon={icon}
                iconBg={bg}
                title={title}
                subtitle={subtitle}
                checked={switches[key]}
                onCheckedChange={(value) =>
                  setSwitches((current) => ({ ...current, [key]: value }))
                }
              />
            ))}
          </div>

          <hr className="border-[#EBEBEB]" />

          <div className="flex flex-col gap-2 pb-6">
            <p className="text-[13px] leading-[18px] font-medium text-black/40">
              Fulfillment options
            </p>
            <div className="flex flex-col gap-4">
              {Object.values(switches).some(Boolean) && (
                <FulfilmentOptionRows
                  settings={{
                    ...switches,
                    deliveryAreas: settings.deliveryAreas,
                  }}
                  onOpen={(href) => saveThen(() => router.push(href))}
                />
              )}
              <p className="rounded-[12px] bg-[#F1F1F1] px-4 py-3 text-[13px] leading-[18px] font-medium text-[#6B7280]">
                You can add more detailed information about how you deliver
                items to customers later in ‘Manage’.
              </p>
            </div>
          </div>
        </div>

        <SetupFooter>
          <Button
            onClick={handleContinue}
            disabled={update.isPending}
            className="h-12 w-full rounded-[48px] text-[16px] font-bold"
          >
            {update.isPending ? <Spinner /> : 'Save and continue'}
          </Button>
        </SetupFooter>
      </div>
    </div>
  )
}

/** Set up orders → Pickup and delivery. */
export function PickupDeliveryScreen() {
  const { data, isError, refetch } = useOrderSettings()

  if (isError) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#F4F6F8] px-8 text-center font-satoshi">
        <p className="text-[14px] font-medium text-[#6B7280]">
          Couldn&apos;t load your delivery settings.
        </p>
        <Button
          variant="outline"
          onClick={() => refetch()}
          className="w-auto px-6"
        >
          Try again
        </Button>
      </div>
    )
  }
  if (!data) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }
  return <PickupDeliveryForm settings={data} />
}
