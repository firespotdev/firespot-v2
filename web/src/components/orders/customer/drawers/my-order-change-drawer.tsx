'use client'

import { useDrawerStore } from '@/services/drawer'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { MyOrdersApi, useMyOrderAction, type MyOrder } from '@/services/orders'
import { reasonPhrase } from '../../shop/order-change-math'
import { ChangeCharges, ChangeLineRow, TotalRow } from '../../shop/order-change-rows'
import { orderErrorMessage } from '../../shop/order-errors'
import { ngn } from '../../shop/order-format'

interface Props {
  order: MyOrder
  closeDrawer: () => void
}

type Answer = 'accept' | 'reject'

/** "Order #001 changed": the shop's change, to accept or reject. */
export function MyOrderChangeDrawer({ order, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const change = order.changeRequest
  const answer = useMyOrderAction((choice: Answer) =>
    choice === 'accept' ? MyOrdersApi.acceptChange(order.id) : MyOrdersApi.rejectChange(order.id),
  )
  if (!change || change.status !== 'pending') {
    return (
      <p className="bg-white px-6 py-10 text-center font-satoshi text-[14px] text-black/60">
        This change has already been answered.
      </p>
    )
  }
  const note = reasonPhrase(change.reason)

  const reply = (choice: Answer) =>
    answer.mutate(choice, {
      onSuccess: () => {
        closeAll()
        showNotificationToast({
          message:
            choice === 'accept'
              ? `Change accepted. ${ngn(change.refund)} is on its way back to you.`
              : `Order cancelled. ${ngn(order.total)} is on its way back to you.`,
        })
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white font-satoshi">
      <header className="relative flex h-13 items-center justify-center border-b border-[#F1F1F1] px-16">
        <h2 className="text-[16px] leading-5 font-bold text-black">Order {order.number} changed</h2>
        <Button
          type="button"
          variant="link"
          onClick={closeDrawer}
          className="absolute top-1/2 right-4 h-auto w-auto -translate-y-1/2 p-0 text-[14px] font-medium text-black underline"
        >
          Close
        </Button>
      </header>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-6">
        {change.lines.map((line) => {
          const item = order.items[line.index]
          const removed = line.to === 0
          return (
            <ChangeLineRow
              key={line.index}
              name={item?.variantLabel ? `${line.name} · ${item.variantLabel}` : line.name}
              note={line.to < line.from ? note : undefined}
              imageUrl={item?.imageUrl}
              quantity={removed ? line.from : line.to}
              max={line.from}
              trailing={removed ? 'Removed' : ngn((item?.unitPrice ?? 0) * line.to)}
            />
          )
        })}
        <ChangeCharges
          subtotal={change.subtotal}
          vat={change.vat}
          vatRate={order.vatRate}
          deliveryFee={change.deliveryFee}
          pickup={order.fulfilment.mode === 'pickup'}
        />
        <TotalRow label="Total" value={ngn(change.total)} strong />
      </div>
      <div className="flex flex-col gap-2 bg-white px-4 pt-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-[0_-1px_1px_0_#00000014]">
        <Button
          type="button"
          disabled={answer.isPending}
          onClick={() => reply('accept')}
          className="h-12 rounded-full bg-black text-[16px] font-bold text-white hover:bg-black/90"
        >
          {answer.isPending && answer.variables === 'accept' ? (
            <Spinner />
          ) : (
            `Accept · get ${ngn(change.refund)} back`
          )}
        </Button>
        <Button
          type="button"
          disabled={answer.isPending}
          onClick={() => reply('reject')}
          className="h-12 rounded-full bg-[#F1F1F1] text-[16px] font-bold text-black hover:bg-[#E9E9E9]"
        >
          {answer.isPending && answer.variables === 'reject' ? <Spinner /> : 'Reject and cancel order'}
        </Button>
      </div>
    </div>
  )
}
