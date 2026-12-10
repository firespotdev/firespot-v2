'use client'

import { XIcon } from '@phosphor-icons/react'
import { useDrawerStore } from '@/services/drawer'
import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { MyOrdersApi, useMyOrderAction, type MyOrder } from '@/services/orders'
import { orderErrorMessage } from '../../shop/order-errors'
import { ngn } from '../../shop/order-format'

interface Props {
  order: MyOrder
  closeDrawer: () => void
}

/** "Cancel this order?": free while the shop hasn't confirmed. */
export function MyOrderCancelDrawer({ order, closeDrawer }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const cancel = useMyOrderAction(() => MyOrdersApi.cancel(order.id))
  const submit = () =>
    cancel.mutate(undefined, {
      onSuccess: () => {
        closeAll()
        showNotificationToast({ message: `Order cancelled. ${ngn(order.total)} is on its way back to you.` })
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })
  return (
    <div className="flex flex-col bg-white font-satoshi">
      <header className="relative flex h-13 items-center justify-center border-b border-[#F1F1F1] px-4">
        <h2 className="text-[16px] leading-6 font-bold text-black">Cancel this order?</h2>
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
      <p className="border-b border-[#F1F1F1] px-4 py-4 text-[14px] leading-5 font-medium text-black">
        The shop hasn’t confirmed yet, so you can cancel for free. You get {ngn(order.total)} back.
      </p>
      <div className="flex items-center justify-end gap-2 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button
          type="button"
          variant="ghost"
          onClick={closeDrawer}
          className="h-10 w-auto rounded-[40px] px-4 text-[14px] font-bold text-black hover:bg-[#F1F1F1]"
        >
          Keep order
        </Button>
        <Button
          type="button"
          disabled={cancel.isPending}
          onClick={submit}
          className="h-10 w-auto min-w-25 rounded-[40px] bg-[#FF002E] px-4 text-[14px] font-bold text-white hover:bg-[#E00029]"
        >
          {cancel.isPending ? <Spinner /> : 'Cancel order'}
        </Button>
      </div>
    </div>
  )
}
