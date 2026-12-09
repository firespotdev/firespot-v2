'use client'

import { useState } from 'react'
import { ArrowLeftIcon, LightningIcon, XIcon } from '@phosphor-icons/react'
import { ToggleOptionCard } from '@/components/orders/setup/toggle-option-card'
import {
  Button,
  Input,
  Label,
  LoaderCircle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  showNotificationToast,
} from '@/components/ui'
import {
  useOrderSettings,
  useUpdateOrderSettings,
  type OrderSettings,
} from '@/services/orders'

type Unit = 'minutes' | 'hours'

const MIN_MINUTES = 30
const MAX_MINUTES = 7 * 24 * 60

interface Props {
  /** Runs after the rules are saved. */
  onDone?: () => void
  closeDrawer: () => void
}

const splitMinutes = (minutes: number): { amount: string; unit: Unit } =>
  minutes % 60 === 0
    ? { amount: String(minutes / 60), unit: 'hours' }
    : { amount: String(minutes), unit: 'minutes' }

function OrderRulesForm({
  settings,
  onDone,
  closeDrawer,
}: Props & { settings: OrderSettings }) {
  const update = useUpdateOrderSettings()
  const initial = splitMinutes(settings.confirmWithinMinutes)
  const [autoAccept, setAutoAccept] = useState(settings.autoAccept)
  const [amount, setAmount] = useState(initial.amount)
  const [unit, setUnit] = useState<Unit>(initial.unit)
  const minutes = Number(amount) * (unit === 'hours' ? 60 : 1)
  const valid =
    Number.isInteger(minutes) &&
    minutes >= MIN_MINUTES &&
    minutes <= MAX_MINUTES

  const done = () => {
    if (!valid) {
      showNotificationToast({
        message: 'Choose between 30 minutes and 7 days.',
      })
      return
    }
    update.mutate(
      { autoAccept, confirmWithinMinutes: minutes },
      {
        onSuccess: () => {
          closeDrawer()
          onDone?.()
        },
        onError: () =>
          showNotificationToast({ message: 'Could not save. Try again.' }),
      },
    )
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-6">
        <ToggleOptionCard
          icon={
            <LightningIcon
              size={24}
              weight="fill"
              color="white"
              className="size-6"
            />
          }
          iconBg="#24C166"
          title="Accept orders automatically"
          subtitle="Off means you confirm each one"
          checked={autoAccept}
          onCheckedChange={setAutoAccept}
        />
        <div>
          <Label
            htmlFor="confirm-within"
            className="mb-2 text-[12px] leading-4 font-medium text-[#6B7280]"
          >
            Time you have to confirm a new order
          </Label>
          <div className="flex h-11 rounded-[8px] shadow-[0px_4px_8px_0px_#0000000A]">
            <Input
              id="confirm-within"
              inputMode="numeric"
              value={amount}
              onChange={(event) =>
                setAmount(event.target.value.replace(/\D/g, '').slice(0, 5))
              }
              className="h-11 min-w-0 flex-1 rounded-none rounded-l-[8px] border-[#D1D5DB] bg-white px-4 text-[14px] font-medium text-[#111827] shadow-none md:text-[14px]"
            />
            <Select
              value={unit}
              onValueChange={(value) => setUnit(value as Unit)}
            >
              <SelectTrigger
                aria-label="Unit"
                className="h-11 w-[98px] shrink-0 rounded-none rounded-r-[8px] border-l-0 border-[#D1D5DB] bg-white px-4 text-[14px] font-medium text-[#111827] shadow-none data-[size=default]:h-11 [&_svg]:size-5"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="minutes">Minutes</SelectItem>
                <SelectItem value="hours">Hours</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <p className="rounded-[12px] bg-[#E5E7EB]/60 px-4 py-3 text-[13px] leading-[18px] font-medium text-[#6B7280]">
        An order you don&apos;t confirm in time is cancelled and the customer is
        refunded automatically. You can cancel an order until it is sent out.
      </p>

      <Button
        onClick={done}
        disabled={update.isPending}
        className="h-12 w-full rounded-[48px] text-[16px] font-bold"
      >
        {update.isPending ? <Spinner /> : 'Done'}
      </Button>
    </div>
  )
}

/** Set up orders → Order rules: auto-accept and the time to confirm. */
export function OrderRulesDrawer({ onDone, closeDrawer }: Props) {
  const { data, isError } = useOrderSettings()

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <header className="relative flex h-13 shrink-0 items-center justify-center border-b border-[#EBEBEB] px-4">
        <Button
          type="button"
          variant="ghost"
          aria-label="Back"
          onClick={closeDrawer}
          className="absolute left-2 size-10 min-h-10 min-w-10 p-0 hover:bg-transparent"
        >
          <ArrowLeftIcon size={24} className="size-6" />
        </Button>
        <h2 className="text-[16px] leading-6 font-bold text-black">
          Order rules
        </h2>
        <Button
          type="button"
          variant="ghost"
          aria-label="Close"
          onClick={closeDrawer}
          className="absolute right-2 size-10 min-h-10 min-w-10 p-0 hover:bg-transparent"
        >
          <XIcon size={24} className="size-6" />
        </Button>
      </header>
      {isError ? (
        <p className="px-8 py-12 text-center text-[14px] font-medium text-[#6B7280]">
          Couldn&apos;t load your order rules. Close and try again.
        </p>
      ) : data ? (
        <OrderRulesForm
          settings={data}
          onDone={onDone}
          closeDrawer={closeDrawer}
        />
      ) : (
        <div className="flex justify-center py-12">
          <LoaderCircle innerBg="#F4F6F8" />
        </div>
      )}
    </div>
  )
}
