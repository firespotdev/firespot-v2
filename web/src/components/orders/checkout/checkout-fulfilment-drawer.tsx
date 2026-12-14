'use client'

import { useState } from 'react'
import { ArrowLeft, MapPin, Route, Store, Truck, X } from 'lucide-react'
import { Button, Spinner, TabSwitch } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import {
  useCheckoutChoices,
  useCheckoutFulfilmentStore,
  type CheckoutChoices,
  type CheckoutFulfilment,
  type CheckoutLine,
} from '@/services/orders'
import { DeliveryAddressStep } from './delivery-address-step'
import {
  ChoiceRow,
  LocationCard,
  PickupInsteadRow,
  SectionLabel,
  nairaWhole,
} from './fulfilment-rows'

type Tab = 'delivery' | 'pickup'
type Area = NonNullable<CheckoutChoices['delivery']>['areas'][number]

interface CheckoutFulfilmentDrawerProps {
  merchantId: string
  lines: CheckoutLine[]
  initialTab?: Tab
  /**
   * Takes the choice instead of the customer's checkout store: the seller's
   * new order, or a payment link. With it the sheet can sit inside another.
   */
  onChoose?: (fulfilment: CheckoutFulfilment) => void
  onClose?: () => void
}

const TABS = [
  { label: 'DELIVERY', value: 'delivery' as const },
  { label: 'PICKUP', value: 'pickup' as const },
]

/** "Shop • Branch", unless the branch name already starts with the shop's. */
const locationTitle = (merchantName: string, spotName: string) =>
  spotName.toLowerCase().startsWith(merchantName.toLowerCase())
    ? spotName
    : `${merchantName} • ${spotName}`

const missingText = (missing: string[]) =>
  missing.length === 1
    ? `${missing[0]} isn’t in stock here`
    : `${missing.length} items aren’t in stock here`

/** Delivery areas, pickup locations and the delivery address, in one sheet. */
export function CheckoutFulfilmentDrawer({
  merchantId,
  lines,
  initialTab = 'delivery',
  onChoose,
  onClose,
}: CheckoutFulfilmentDrawerProps) {
  const closeDrawer = useDrawerStore((state) => state.closeDrawer)
  const storeChoice = useCheckoutFulfilmentStore((state) => state.choose)
  const choose = (shop: string, fulfilment: CheckoutFulfilment) =>
    onChoose ? onChoose(fulfilment) : storeChoice(shop, fulfilment)
  const { data: choices, isLoading } = useCheckoutChoices(merchantId, lines)
  const [tab, setTab] = useState<Tab>(initialTab)
  const [area, setArea] = useState<Area | null>(null)

  const close = onClose ?? (() => closeDrawer('checkout-fulfilment'))
  const canPickUp = Boolean(choices?.pickup.length)
  const pickupInstead = canPickUp
    ? () => {
        setArea(null)
        setTab('pickup')
      }
    : undefined

  const chooseAddress = (address: string) => {
    if (!area) return
    choose(merchantId, {
      mode: 'delivery',
      areaId: area.id,
      areaName: area.name,
      fee: area.fee,
      address,
    })
    close()
  }

  return (
    <div className="flex max-h-[90dvh] min-h-0 w-full flex-col bg-white font-satoshi">
      <header className="flex shrink-0 items-center justify-between px-2 py-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => (area ? setArea(null) : close())}
          aria-label="Back"
        >
          <ArrowLeft className="size-6" />
        </Button>
        {area ? (
          <h2 className="text-[14px] leading-5 font-bold">Enter delivery address</h2>
        ) : (
          <TabSwitch
            value={tab}
            onChange={setTab}
            options={TABS}
            maxW="max-w-[200px]"
            bgClassName="bg-[#ECEEF1]"
            className="py-1 [&>button]:py-2 [&>button]:text-[10px] [&>button]:leading-3.5 [&>button]:tracking-[1px]"
          />
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={close}
          aria-label="Close"
        >
          <X className="size-6" />
        </Button>
      </header>

      {isLoading || !choices ? (
        <div className="grid h-48 place-items-center">
          <Spinner />
        </div>
      ) : area ? (
        <DeliveryAddressStep
          onChoose={chooseAddress}
          onPickupInstead={pickupInstead}
        />
      ) : tab === 'delivery' ? (
        <DeliveryTab
          choices={choices}
          onArea={setArea}
          onPickupInstead={pickupInstead}
        />
      ) : (
        <PickupTab
          choices={choices}
          merchantName={choices.merchantName}
          onPick={(spotId, spotName) => {
            choose(merchantId, { mode: 'pickup', spotId, spotName })
            close()
          }}
          onDeliverInstead={choices.delivery ? () => setTab('delivery') : undefined}
        />
      )}
    </div>
  )
}

function DeliveryTab({
  choices,
  onArea,
  onPickupInstead,
}: {
  choices: CheckoutChoices
  onArea: (area: Area) => void
  onPickupInstead?: () => void
}) {
  const delivery = choices.delivery
  const blocked = Boolean(delivery?.missing.length)
  return (
    <div className="min-h-0 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
      {!delivery && (
        <p className="px-4 py-6 text-center text-[14px] font-medium text-black/50">
          This shop doesn’t deliver. You can pick your order up instead.
        </p>
      )}
      {delivery && blocked && (
        <p className="px-3 pt-2 pb-2 text-[12px] leading-4 font-medium text-[#B45309]">
          {missingText(delivery.missing).replace(' here', ' for delivery')}
        </p>
      )}
      {delivery?.areas.map((area) => (
        <ChoiceRow
          key={area.id}
          disabled={blocked}
          className="font-bold"
          icon={<Route className="size-6 text-[#0075FF]" />}
          label={area.name}
          trailing={
            <span className="shrink-0 font-bold">{nairaWhole(area.fee)}</span>
          }
          onClick={() => onArea(area)}
        />
      ))}
      {onPickupInstead && <PickupInsteadRow onClick={onPickupInstead} />}
    </div>
  )
}

function PickupTab({
  choices,
  merchantName,
  onPick,
  onDeliverInstead,
}: {
  choices: CheckoutChoices
  merchantName: string
  onPick: (spotId: string, spotName: string) => void
  onDeliverInstead?: () => void
}) {
  const here = choices.pickup.find(
    (spot) => spot.spotId === choices.shoppingSpot?.id,
  )
  const others = choices.pickup.filter((spot) => spot !== here)
  const cheapest = choices.delivery?.areas.reduce(
    (min, area) => Math.min(min, area.fee),
    Number.POSITIVE_INFINITY,
  )

  const card = (spot: (typeof choices.pickup)[number], isHere: boolean) => {
    const available = spot.missing.length === 0
    return (
      <LocationCard
        key={spot.spotId}
        disabled={!available}
        onClick={() => onPick(spot.spotId, spot.name)}
        icon={
          isHere && available ? (
            <span className="grid size-9 place-items-center rounded-full bg-[#22C55E]">
              <MapPin className="size-5 fill-white text-[#22C55E]" />
            </span>
          ) : (
            <span className="grid size-9 place-items-center rounded-full bg-[#BDBDBD]">
              <Store className="size-5 text-white" />
            </span>
          )
        }
        title={locationTitle(merchantName, spot.name)}
        subtitle={available ? spot.address : missingText(spot.missing)}
      />
    )
  }

  return (
    <div className="min-h-0 overflow-y-auto bg-[#F9FAFB] pb-[max(1rem,env(safe-area-inset-bottom))]">
      {choices.pickup.length === 0 && (
        <p className="px-4 py-6 text-center text-[14px] font-medium text-black/50">
          This shop doesn’t offer pickup.
        </p>
      )}
      {here && (
        <>
          <SectionLabel>You’re shopping here</SectionLabel>
          <div className="px-4">{card(here, true)}</div>
        </>
      )}
      {others.length > 0 && (
        <>
          <SectionLabel>Other locations</SectionLabel>
          <div className="space-y-3 px-4">
            {others.map((spot) => card(spot, false))}
          </div>
        </>
      )}
      {onDeliverInstead && (
        <>
          <SectionLabel>More options</SectionLabel>
          <div className="px-4">
            <LocationCard
              onClick={onDeliverInstead}
              icon={
                <span className="grid size-9 place-items-center rounded-full bg-[#0A7AFF]">
                  <Truck className="size-5 text-white" />
                </span>
              }
              title="Deliver to me instead"
              subtitle={
                cheapest !== undefined && Number.isFinite(cheapest)
                  ? `Own delivery · From ₦${new Intl.NumberFormat('en-NG').format(cheapest)}`
                  : 'Own delivery'
              }
            />
          </div>
        </>
      )}
    </div>
  )
}
