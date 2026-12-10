'use client'

import { useMemo, useState } from 'react'
import { XIcon, ArrowLeftIcon } from '@phosphor-icons/react'
import { useDrawerStore } from '@/services/drawer'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import {
  ShopOrdersApi,
  useShopOrderAction,
  type SellerCancelReason,
  type ShopOrder,
} from '@/services/orders'
import { previewChange } from '../order-change-math'
import { ChangeCharges, ChangeLineRow, TotalRow } from '../order-change-rows'
import { orderErrorMessage } from '../order-errors'
import { useSwapDrawer } from '../../use-swap-drawer'
import { ngn } from '../order-format'

interface Props {
  order: ShopOrder
  /** Carried over when the seller came from the cancel sheet. */
  reason?: SellerCancelReason
  /** Opened from "Why are you cancelling?": the back arrow returns there. */
  fromCancel?: boolean
  closeDrawer: () => void
}

/** "Review selection": lower quantities or remove items, then refund the rest. */
export function ReviewSelectionDrawer({ order, reason, fromCancel, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const swapDrawer = useSwapDrawer()
  const [quantities, setQuantities] = useState(() => order.items.map((item) => item.quantity))
  const preview = useMemo(() => previewChange(order, quantities), [order, quantities])
  const changed = quantities.some((quantity, index) => quantity < order.items[index].quantity)
  const empty = quantities.every((quantity) => quantity === 0)
  const send = useShopOrderAction(() =>
    ShopOrdersApi.sendChange(order.id, {
      lines: quantities
        .map((quantity, index) => ({ index, quantity }))
        .filter((line) => line.quantity !== order.items[line.index].quantity),
      reason,
    }),
  )

  const setQuantity = (index: number, quantity: number) =>
    setQuantities((current) => current.map((q, i) => (i === index ? quantity : q)))

  const confirm = () =>
    send.mutate(undefined, {
      onSuccess: () => {
        closeAll()
        showNotificationToast({ message: 'Change sent. The customer has an hour to answer.' })
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white font-satoshi">
      <header className="relative flex min-h-13 flex-col items-center justify-center border-b border-[#F1F1F1]/10 px-12 py-1.5 text-center">
        <h2 className="text-[16px] leading-5 font-bold text-black">Review selection</h2>
        <p className="text-[14px] leading-5 font-medium text-black/50">Modify based on availability</p>
        {fromCancel && (
          <Button
            type="button"
            variant="ghost"
            aria-label="Back"
            onClick={() => swapDrawer({ type: 'order-cancel', props: { order, reason } })}
            className="absolute top-1/2 left-2 size-10 -translate-y-1/2 p-0 hover:bg-transparent"
          >
            <ArrowLeftIcon className="size-6" />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          aria-label="Close"
          onClick={closeDrawer}
          className="absolute top-1/2 right-2 size-10 -translate-y-1/2 p-0 hover:bg-transparent"
        >
          <XIcon className="size-6" />
        </Button>
      </header>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-6">
        {order.items.map((item, index) => (
          <ChangeLineRow
            key={`${item.name}-${index}`}
            name={item.variantLabel ? `${item.name} · ${item.variantLabel}` : item.name}
            imageUrl={item.imageUrl}
            quantity={quantities[index]}
            max={item.quantity}
            onQuantity={(quantity) => setQuantity(index, quantity)}
            trailing={ngn(item.unitPrice * quantities[index])}
          />
        ))}
        <ChangeCharges
          subtotal={preview.subtotal}
          vat={preview.vat}
          vatRate={order.vatRate}
          deliveryFee={order.deliveryFee}
          pickup={order.fulfilment.mode === 'pickup'}
        />
        <div className="flex flex-col gap-3">
          <TotalRow label="New total" value={ngn(preview.total)} strong />
          <TotalRow
            label="Refund to customer"
            value={ngn(Math.max(0, preview.refund))}
            strong
            className="text-[#FF8D28]"
          />
        </div>
        <p className="rounded-lg bg-[#F4F6F8] px-3 py-2 text-[12px] leading-4 font-medium text-[#6B7280]">
          {empty
            ? 'To remove every item, cancel the order instead.'
            : 'Some items in this order have been modified. The customer would receive an updated summary and the difference refunded to them.'}
        </p>
      </div>
      <div className="flex gap-2 bg-white p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]">
        <Button
          type="button"
          onClick={closeDrawer}
          className="h-10 flex-1 rounded-[40px] bg-[#F1F1F1] text-[14px] font-bold text-black hover:bg-[#E9E9E9]"
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!changed || empty || send.isPending}
          onClick={confirm}
          className="h-10 flex-1 rounded-[40px] bg-[#24C166] text-[14px] font-bold text-white hover:bg-[#1FAE5B] disabled:bg-[#24C166]/40"
        >
          {send.isPending ? <Spinner /> : 'Confirm'}
        </Button>
      </div>
    </div>
  )
}
