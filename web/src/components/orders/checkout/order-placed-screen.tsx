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
      className="h-auto w-full justify-start gap-3 rounded-none px-3 py-3 text-left whitespace-normal hover:bg-[#F9FAFB]"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-bold text-[#111827]">
          {title}
        </span>
        <span className="mt-0.5 block text-[14px] font-medium text-[#6B7280]">
          {subtitle}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-[#9CA3AF]" />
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
  const confirmed = checkout.order && checkout.order.status !== 'new'

  return (
    <div className="h-dvh overflow-hidden bg-[#26C267] font-satoshi text-white">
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

        <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pt-16 text-center">
          <span className="grid size-[72px] place-items-center rounded-full border-[3px] border-white">
            <Check className="size-9" strokeWidth={3} />
          </span>
          <h1 className="mt-6 text-[22px] font-bold tracking-[-0.4px]">
            Order placed successfully
          </h1>
          <p className="mt-1 max-w-[260px] text-[15px] font-medium text-white/90">
            {confirmed
              ? `${merchant.name} is preparing your order.`
              : `Awaiting confirmation from ${merchant.name}.`}
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={onDetails}
            className="mt-6 h-9 w-auto gap-2 rounded-full bg-black/15 px-4 text-[11px] font-bold tracking-[1.2px] text-white uppercase hover:bg-black/20 hover:text-white"
          >
            <ReceiptText className="size-4" />
            Details
          </Button>

          <div className="mt-6 w-full divide-y divide-[#F1F1F1] overflow-hidden rounded-[12px] bg-white">
            <LinkRow
              onClick={onContinueShopping}
              icon={
                <span className="size-10 shrink-0 overflow-hidden rounded-full bg-[#E9EDF1]">
                  {merchant.imageUrl && (
                    <Image
                      src={merchant.imageUrl}
                      alt=""
                      width={40}
                      height={40}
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
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#1DA1F2] text-white">
                  <MessageCircleHeart className="size-5" />
                </span>
              }
              title="We value your feedback."
              subtitle={`Tell us at ${merchant.name} how we can improve our services.`}
            />
          </div>
        </main>

        <TagFooter color="#FFFFFF" icon="brand_white" className="shrink-0 pb-[max(1.5rem,env(safe-area-inset-bottom))]" />
      </div>
    </div>
  )
}
