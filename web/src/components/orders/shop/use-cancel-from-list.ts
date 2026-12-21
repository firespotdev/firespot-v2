'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { showNotificationToast } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import { ShopOrdersApi, shopOrderKey, type OrderListItem } from '@/services/orders'
import { orderErrorMessage } from './order-errors'

/**
 * Cancel on an Orders list card: the same sheet as on the order. The sheet
 * and its "Modify instead" need the whole order, which a card doesn't have.
 */
export function useCancelFromList() {
  const queryClient = useQueryClient()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const load = useMutation({
    mutationFn: ({ id }: OrderListItem) => ShopOrdersApi.get(id),
    onSuccess: (order) => {
      queryClient.setQueryData(shopOrderKey(order.id), order)
      openDrawer({ type: 'order-cancel', props: { order } })
    },
    onError: (error) =>
      showNotificationToast({ message: orderErrorMessage(error), mode: 'error' }),
  })

  return {
    open: (order: OrderListItem) => load.mutate(order),
    busyId: load.isPending ? load.variables.id : null,
  }
}
