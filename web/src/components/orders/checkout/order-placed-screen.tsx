'use client'

import Image from 'next/image'
import type { ReactNode } from 'react'
import { Check, ChevronRight, MessageCircleHeart, ReceiptText } from 'lucide-react'
import { Button, TagFooter } from '@/components/ui'
import type { OrderCheckout } from '@/services/orders'

interface OrderPlacedScreenProps {
  checkout: OrderCheckout
  onDone: () => void
  onDetails: () => void
  onContinueShopping: () => void
  onFeedback: () => void
}

function LinkRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: ReactNode
  title: string
  subtitle: string
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      className="h-auto w-full justify-start gap-3 rounded-none p-3 text-left whitespace-normal hover:bg-[#FAFAFA]"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] leading-tight font-bold text-black">
          {title}
        </span>
        <span className="mt-0.5 block text-[13px] leading-[125%] font-medium text-black/50">
          {subtitle}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#868788]" />
    </Button>
  )
}

/** Green "Order placed successfully" after the order's payment lands. */
export function OrderPlacedScreen({
  checkout,
  onDone,
  onDetails,
  onContinueShopping,
  onFeedback,
}: OrderPlacedScreenProps) {
  const { merchant } = checkout
  const status = checkout.order?.status
  const line =
    status === 'cancelled'
      ? `This order was cancelled. Your money is on its way back to you.`
      : status && status !== 'new'
        ? `${merchant.name} is preparing your order.`
        : `Awaiting confirmation from ${merchant.name}.`

  return (
    <div className="h-dvh overflow-hidden bg-[#24C166] font-satoshi text-white">
      <div className="mx-auto flex h-full max-w-125 flex-col">
        <header className="flex shrink-0 justify-end px-4 py-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onDone}
            className="h-9 w-auto px-1 text-[16px] font-bold text-white hover:bg-transparent hover:text-white"
          >
            Done
          </Button>
        </header>

        <main className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-5 text-center">
          <span className="mb-5 grid size-16 shrink-0 place-items-center rounded-full border-4 border-white">
            <Check className="size-9" strokeWidth={3} />
          </span>
          <h1 className="mb-1.5 text-[20px] leading-tight font-bold tracking-[-0.4px]">
            Order placed successfully
          </h1>
          <p className="max-w-80 text-[14px] leading-[125%] font-medium">
            {line}
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={onDetails}
            className="mt-6 h-9 w-auto gap-1.5 rounded-full bg-[#33A061] px-3.5 text-[10px] font-bold tracking-[1px] text-white uppercase shadow-sm hover:bg-[#33A061]/80 hover:text-white"
          >
            <ReceiptText className="size-4" />
            Details
          </Button>

          <div className="mt-7 w-full divide-y divide-[#F1F1F1] overflow-hidden rounded-[12px] bg-white shadow-[0px_4px_8px_0px_#0000000A]">
            <LinkRow
              onClick={onContinueShopping}
              icon={
                <span className="size-9 shrink-0 overflow-hidden rounded-full border border-[#F1F1F1] bg-[#E9EDF1]">
                  {merchant.imageUrl && (
                    <Image
                      src={merchant.imageUrl}
                      alt=""
                      width={36}
                      height={36}
                      className="size-full object-cover"
                    />
                  )}
                </span>
              }
              title={merchant.name}
              subtitle="Continue shopping"
            />
            <LinkRow
              onClick={onFeedback}
              icon={
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#1DA1F2] text-white">
                  <MessageCircleHeart className="size-5" />
                </span>
              }
              title="We value your feedback."
              subtitle={`Tell us at ${merchant.name} how we can improve our services.`}
            />
          </div>
        </main>

        <TagFooter color="#FFFFFF" icon="brand_white" className="shrink-0 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" />
      </div>
    </div>
  )
}
