'use client'

import Image from 'next/image'
import { ChevronDown, Share, X } from 'lucide-react'
import { Button } from '@/components/ui'
import type { PaymentRail } from '@/components/custom-drawer/rail-picker-drawer'
import { PaymentCheckoutFooter } from '@/components/pay/payment-checkout-footer'
import { formatAmount, formatSaleTime } from '@/components/pay/utils'
import { useDrawerStore } from '@/services/drawer'
import type { OrderCheckout } from '@/services/orders'
import type { SavedCard } from '@/services/sales/interface'
import { placeName } from './place-name'

interface OrderPayScreenProps {
  checkout: OrderCheckout
  /** In place of when the order was made, e.g. "Pay by tomorrow, 3:10 PM". */
  timeNote?: string
  /** In place of where it goes, e.g. "plus delivery, or free pickup". */
  fulfilmentNote?: string
  /** Saved card, or Paystack with a channel picked on Pay. */
  selectedRail: Extract<PaymentRail, 'saved' | 'multiple'>
  /** The card charged when the rail is "saved". */
  savedCard?: SavedCard
  onChangeMethod: () => void
  onPay: () => void
  onShare: () => void
  onClose: () => void
  isPaying: boolean
}

/** "Theatre of Dreams" as "theatreofdreams", the way Figma writes the shop's handle. */
const shopHandle = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

const fulfilmentText = (checkout: OrderCheckout) =>
  checkout.fulfilment.mode === 'delivery'
    ? `delivered to ${checkout.fulfilment.areaName ?? 'you'}`
    : `pickup at ${
        checkout.fulfilment.spotName
          ? placeName(checkout.fulfilment.spotName, checkout.merchant.name)
          : 'the shop'
      }`

/** "Pay" for an order: who it's from, the total, what and where, and how. */
export function OrderPayScreen({
  checkout,
  timeNote,
  fulfilmentNote,
  selectedRail,
  savedCard,
  onChangeMethod,
  onPay,
  onShare,
  onClose,
  isPaying,
}: OrderPayScreenProps) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { merchant } = checkout

  const showItems = () =>
    openDrawer({
      type: 'sale-items',
      props: {
        items: checkout.items.map((item) => ({
          productId: item.productId,
          productName: item.name,
          productImageUrl: item.imageUrl,
          price: item.unitPrice,
          quantity: item.quantity,
          selectedVariant: item.variantLabel
            ? { label: item.variantLabel }
            : undefined,
        })),
      },
    })

  return (
    <div className="h-dvh overflow-hidden bg-white font-satoshi">
      <div className="mx-auto flex h-full max-w-125 flex-col bg-[#F4F6F8]">
        <header className="flex shrink-0 items-center justify-between px-4 py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onShare}
            aria-label="Share"
            className="rounded-[12px] bg-[#00000014] text-[#868788]"
          >
            <Share className="size-4" />
          </Button>
          <h1 className="text-base font-bold text-black">Pay</h1>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[12px] bg-[#00000014] text-[#868788]"
          >
            <X className="size-4" />
          </Button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6 text-center">
          <div className="flex size-24 items-center justify-center overflow-hidden rounded-full border border-[#F1F1F1] bg-[#E9EDF1]">
            {merchant.imageUrl ? (
              <Image
                src={merchant.imageUrl}
                alt={merchant.name}
                width={96}
                height={96}
                className="size-full object-cover"
              />
            ) : (
              <Image
                src="/icons/store_solid.svg"
                width={32}
                height={32}
                alt=""
              />
            )}
          </div>
          <h2 className="mt-4 text-[20px] leading-[125%] font-bold -tracking-[0.4px] text-black">
            {merchant.name}
          </h2>
          {shopHandle(merchant.name) && (
            <p className="mt-1 text-sm font-medium text-[#00000080]">
              Order from @{shopHandle(merchant.name)}
            </p>
          )}

          <p className="mt-5 font-sofia-pro text-[52px] leading-none font-medium -tracking-[3px] text-black">
            ₦{formatAmount(checkout.total)}
          </p>

          <p className="mt-5 flex flex-wrap items-center justify-center gap-x-1 text-sm font-medium text-[#00000080]">
            <span>For</span>
            <Button
              type="button"
              variant="ghost"
              onClick={showItems}
              className="h-auto w-auto gap-px p-0 text-sm font-medium text-black underline underline-offset-3 hover:bg-transparent has-[>svg]:px-0"
            >
              {checkout.itemCount} item{checkout.itemCount === 1 ? '' : 's'}
              <ChevronDown className="size-3.5" />
            </Button>
            <span>{fulfilmentNote ?? fulfilmentText(checkout)}</span>
          </p>
          <p className="mt-2 text-sm font-medium text-[#00000066]">
            {timeNote ?? formatSaleTime(checkout.createdAt)}
          </p>
        </div>

        {/* The same footer and payment drawers as QR payments. */}
        <PaymentCheckoutFooter
          merchant={{
            hasPaystackCollection: true,
            paystackCollectionChannels: checkout.merchant.paystackChannels,
          }}
          selectedRail={selectedRail}
          qrType="dynamic"
          savedCard={savedCard}
          onAction={onPay}
          onChangePaymentMethod={onChangeMethod}
          onChangeAccount={onChangeMethod}
          isSubmitting={isPaying}
        />
      </div>
    </div>
  )
}
