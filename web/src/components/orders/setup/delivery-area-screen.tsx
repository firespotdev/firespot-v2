'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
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
import { useSafeBack } from '@/hooks/use-safe-back'
import { formatCurrency } from '@/lib/utils'
import {
  useOrderSettings,
  useUpdateOrderSettings,
  type DeliveryArea,
  type OrderSettings,
} from '@/services/orders'
import { SetupHeader } from './setup-header'

type FeeType = 'flat' | 'none'

const MAX_FEE = 1_000_000
const toAmount = (text: string) => Number(text.replace(/[^0-9.]/g, ''))

function DeliveryAreaForm({
  area,
  settings,
  onDone,
}: {
  area: DeliveryArea
  settings: OrderSettings
  onDone: () => void
}) {
  const update = useUpdateOrderSettings()
  const [name, setName] = useState(area.name)
  const [feeType, setFeeType] = useState<FeeType>(
    area.fee === null ? 'none' : 'flat',
  )
  const [fee, setFee] = useState(
    area.fee === null ? '' : formatCurrency(area.fee),
  )
  const amount = toAmount(fee)
  const valid =
    name.trim().length > 0 &&
    (feeType === 'none' ||
      (fee.trim() !== '' && amount >= 0 && amount <= MAX_FEE))

  const save = () => {
    if (!valid) {
      showNotificationToast({
        message: 'Add the area and a fee up to NGN 1,000,000.',
      })
      return
    }
    const next: DeliveryArea = {
      id: area.id,
      name: name.trim(),
      fee: feeType === 'none' ? null : Math.round(amount * 100) / 100,
    }
    update.mutate(
      {
        deliveryAreas: settings.deliveryAreas.map((item) =>
          item.id === area.id ? next : item,
        ),
      },
      {
        onSuccess: onDone,
        onError: () =>
          showNotificationToast({ message: 'Could not save. Try again.' }),
      },
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white font-satoshi">
      <SetupHeader
        title={`${area.name} delivery`}
        onBack={onDone}
        className="bg-white"
      />

      <div className="flex flex-1 flex-col gap-6 p-4">
        <div>
          <Label
            htmlFor="area-name"
            className="mb-2 text-[12px] leading-4 font-medium text-[#6B7280]"
          >
            Area
          </Label>
          <Input
            id="area-name"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            className="h-11 rounded-[8px] border-[#D1D5DB] px-4 text-[14px] font-medium md:text-[14px]"
          />
        </div>

        <div>
          <Label
            htmlFor="area-fee"
            className="mb-2 text-[12px] leading-4 font-medium text-[#6B7280]"
          >
            Delivery fee
          </Label>
          <div className="flex h-11 rounded-[8px] shadow-[0px_4px_8px_0px_#0000000A]">
            <div className="relative min-w-0 flex-1">
              {feeType === 'flat' && (
                <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[14px] font-medium text-black">
                  NGN
                </span>
              )}
              <Input
                id="area-fee"
                inputMode="decimal"
                disabled={feeType === 'none'}
                value={feeType === 'none' ? 'Not offered' : fee}
                placeholder="0.00"
                onFocus={() => setFee(fee.replace(/,/g, ''))}
                onBlur={() =>
                  fee.trim() && setFee(formatCurrency(toAmount(fee)))
                }
                onChange={(event) =>
                  setFee(event.target.value.replace(/[^0-9.]/g, ''))
                }
                className="h-11 rounded-none rounded-l-[8px] border-[#D1D5DB] pr-4 pl-[50px] text-[14px] font-medium shadow-none disabled:pl-4 md:text-[14px]"
              />
            </div>
            <Select
              value={feeType}
              onValueChange={(value) => setFeeType(value as FeeType)}
            >
              <SelectTrigger
                aria-label="Fee type"
                className="h-11 w-auto min-w-[107px] shrink-0 rounded-none rounded-r-[8px] border-l-0 border-[#D1D5DB] px-4 text-[14px] font-medium text-[#111827] shadow-none data-[size=default]:h-11 [&_svg]:size-5"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="flat">Flat fee</SelectItem>
                <SelectItem value="none">Not offered</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <footer className="sticky bottom-0 z-10 flex justify-end gap-3 border-t border-[#F1F1F1] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          variant="ghost"
          onClick={onDone}
          className="h-10 w-auto rounded-[40px] px-4 text-[14px] font-bold"
        >
          Cancel
        </Button>
        <Button
          onClick={save}
          disabled={update.isPending}
          className="h-10 w-auto rounded-[40px] px-4 text-[14px] font-bold"
        >
          {update.isPending ? <Spinner /> : 'Save'}
        </Button>
      </footer>
    </div>
  )
}

/** Set up orders → Delivery fee for one area, chosen by ?id=. */
export function DeliveryAreaScreen() {
  const id = useSearchParams().get('id')
  const back = useSafeBack('/settings/fulfillment/delivery')
  const { data, isError } = useOrderSettings()
  const area = data?.deliveryAreas.find((item) => item.id === id)

  if (isError || (data && !area)) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-white px-8 text-center font-satoshi">
        <p className="text-[14px] font-medium text-[#6B7280]">
          {isError
            ? 'Couldn’t load this area.'
            : 'This delivery area no longer exists.'}
        </p>
        <Button variant="outline" onClick={back} className="w-auto px-6">
          Go back
        </Button>
      </div>
    )
  }
  if (!data || !area) {
    return (
      <div className="flex h-dvh items-center justify-center bg-white">
        <LoaderCircle innerBg="#FFFFFF" />
      </div>
    )
  }
  return (
    <DeliveryAreaForm key={area.id} area={area} settings={data} onDone={back} />
  )
}
