'use client'

import { useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import {
  ShopOrdersApi,
  useShopOrderAction,
  type SellerCancelReason,
  type ShopOrder,
} from '@/services/orders'
import { CANCEL_REASONS } from '../order-change-math'
import { orderErrorMessage } from '../order-errors'
import { SheetHeader } from './sheet-header'
import { useSwapDrawer } from '../../use-swap-drawer'

interface Props {
  order: ShopOrder
  /** The reason picked before, when coming back from Review selection. */
  reason?: SellerCancelReason
  closeDrawer: () => void
}

/** "Why are you cancelling?": a reason the customer sees, then a full refund. */
export function CancelOrderDrawer({ order, reason: picked, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const swapDrawer = useSwapDrawer()
  const [reason, setReason] = useState<SellerCancelReason | null>(picked ?? null)
  const cancel = useShopOrderAction((why: SellerCancelReason) =>
    ShopOrdersApi.cancel(order.id, why),
  )
  const canModify = order.status === 'new' && !order.changePending

  const submit = () => {
    if (!reason) return
    cancel.mutate(reason, {
      onSuccess: () => {
        closeAll()
        showNotificationToast({ message: 'Order cancelled. The customer is being refunded.' })
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })
  }

  const modify = () =>
    swapDrawer({
      type: 'order-review-selection',
      props: { order, reason: reason ?? undefined, fromCancel: true },
    })

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <div className="border-b border-[#EBEBEB]">
        <SheetHeader title="Why are you cancelling?" onBack={closeDrawer} onClose={closeDrawer} />
      </div>
      <div className="flex flex-col gap-3 px-3 py-2">
        <div
          role="radiogroup"
          aria-label="Reason"
          className="overflow-hidden rounded-xl border border-[#F4F6F8] bg-white shadow-[0_4px_8px_0_#0000000A]"
        >
          {CANCEL_REASONS.map((option) => {
            const chosen = option.value === reason
            return (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                role="radio"
                aria-checked={chosen}
                onClick={() => setReason(option.value)}
                className="flex h-15 w-full items-center justify-between rounded-none border-b border-[#EBEBEB] px-4.5 text-[14px] leading-4.75 font-bold text-[#0F172A] last:border-b-0 hover:bg-[#F9FAFB]"
              >
                {option.label}
                {chosen && <CheckIcon weight="bold" className="size-5 text-[#24C166]" />}
              </Button>
            )
          })}
        </div>
        <p className="rounded-lg bg-[#F1F1F1] px-3 py-2.5 text-[13px] leading-4.5 font-medium text-[#6B7280]">
          The customer will see this reason. Choose the most accurate one.
        </p>
      </div>
      <div className="flex flex-col items-center gap-4 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          disabled={!reason || cancel.isPending}
          onClick={submit}
          className="h-12 w-full rounded-full bg-[#FF002E] text-[16px] leading-6 font-bold text-white hover:bg-[#E00029] disabled:bg-[#FF002E]/40"
        >
          {cancel.isPending ? <Spinner /> : 'Cancel order'}
        </Button>
        {canModify && (
          <p className="text-[14px] leading-5 font-bold text-black/50">
            Only some items missing?{' '}
            <Button
              type="button"
              variant="link"
              onClick={modify}
              className={cn(
                'h-auto p-0 text-[14px] leading-5 font-bold',
                'bg-linear-to-r from-[#D72483] to-[#FB5012] bg-clip-text text-transparent',
              )}
            >
              Modify instead
            </Button>
          </p>
        )}
      </div>
    </div>
  )
}
