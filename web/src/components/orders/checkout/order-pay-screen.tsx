'use client'

import Image from 'next/image'
import { ChevronDown, Share, X } from 'lucide-react'
import { Button, Spinner, TagFooter } from '@/components/ui'
import {
  PaymentRailIcon,
  SavedCardIcon,
} from '@/components/pay/payment-checkout-footer'
import { formatAmount, formatSaleTime } from '@/components/pay/utils'
import { useDrawerStore } from '@/services/drawer'
import type { OrderCheckout } from '@/services/orders'
import type { SavedCard } from '@/services/sales/interface'

interface OrderPayScreenProps {
  checkout: OrderCheckout
  /** The card that will be charged; none means Paystack's own page. */
  savedCard?: SavedCard
  onChangeMethod?: () => void
  onPay: () => void
  onShare: () => void
  onClose: () => void
  isPaying: boolean
}

const fulfilmentText = (checkout: OrderCheckout) =>
  checkout.fulfilment.mode === 'delivery'
    ? `delivered to ${checkout.fulfilment.areaName ?? 'you'}`
    : `for pickup at ${checkout.fulfilment.spotName ?? 'the shop'}`

/** "Pay" for an order: who it's from, the total, what and where, and how. */
export function OrderPayScreen({
  checkout,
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
          {merchant.slug && (
            <p className="mt-1 text-sm font-medium text-[#00000080]">
              Order from @{merchant.slug}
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
              className="h-auto w-auto gap-px p-0 text-sm font-medium text-black underline underline-offset-3 hover:bg-transparent"
            >
              {checkout.itemCount} item{checkout.itemCount === 1 ? '' : 's'}
              <ChevronDown className="size-3.5" />
            </Button>
            <span>{fulfilmentText(checkout)}</span>
          </p>
          <p className="mt-2 text-sm font-medium text-[#00000066]">
            {formatSaleTime(checkout.createdAt)}
          </p>
        </div>

        <section className="shrink-0 rounded-t-[12px] border-t border-[#E7E9EC] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-1px_1px_0px_rgba(0,0,0,0.08)]">
          <div className="flex min-w-0 items-center gap-3">
            {savedCard ? (
              <SavedCardIcon brand={savedCard.brand} />
            ) : (
              <PaymentRailIcon rail="multiple" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[#64748B]">
                Payment method
              </p>
              <p className="truncate text-sm font-bold">
                {savedCard
                  ? `${savedCard.brand.toUpperCase()} (***${savedCard.last4})`
                  : 'Card, bank transfer or USSD'}
              </p>
            </div>
            {onChangeMethod && (
              <Button
                type="button"
                variant="ghost"
                onClick={onChangeMethod}
                className="h-9 w-auto shrink-0 rounded-full bg-[#F1F1F1] px-3.5 text-[10px] font-bold tracking-[1px] text-black uppercase"
              >
                Change
              </Button>
            )}
          </div>
          <Button onClick={onPay} disabled={isPaying} className="mt-4">
            {isPaying ? <Spinner /> : 'Pay instantly ⚡'}
          </Button>
          <TagFooter className="pt-7 pb-0" />
        </section>
      </div>
    </div>
  )
}
