'use client'

import { useMutation } from '@tanstack/react-query'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { showNotificationToast } from '@/components/ui'
import type { Customer } from '@/services/customers/customersApi'
import { useDrawerStore } from '@/services/drawer'
import { DraftsApi, type CheckoutFulfilment, type DraftOrder } from '@/services/orders'
import type { OrderCustomer } from './create-order-drawer'

const toOrderCustomer = (customer: Customer): OrderCustomer => ({
  name: customer.name,
  phone: customer.phoneNumber,
  photoUrl: customer.profilePhotoUrl,
})

/** The seller's choice on a draft, in the shape Review shows. */
const draftFulfilment = (draft: DraftOrder): CheckoutFulfilment | null => {
  const chosen = draft.fulfilment
  if (!chosen) return null
  return chosen.mode === 'delivery'
    ? {
        mode: 'delivery',
        areaId: chosen.areaId ?? '',
        areaName: chosen.areaName ?? '',
        fee: chosen.fee,
        address: chosen.address ?? '',
      }
    : { mode: 'pickup', spotId: chosen.spotId, spotName: chosen.spotName ?? '' }
}

/**
 * Opens Create order: for a customer already picked (their options), or from
 * "Who is this order for?" (the Orders plus button). Each step replaces the
 * last sheet instead of stacking on it.
 */
export function useStartOrder() {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)

  const openCreate = (props: Record<string, unknown>) => {
    closeAllDrawers()
    openDrawer({ type: 'create-order', direction: 'bottom', props })
  }

  const forCustomer = (customer: Customer) =>
    openCreate({ customer: toOrderCustomer(customer) })

  const pickCustomer = () => {
    closeAllDrawers()
    openDrawer({
      type: 'customer-select',
      direction: 'bottom',
      props: {
        title: 'Who is this order for?',
        showSkip: true,
        onSelect: forCustomer,
      },
    })
  }

  /** Reopens a draft in Review, to change it and send a fresh link. */
  const reopen = useMutation({
    mutationFn: DraftsApi.get,
    onSuccess: (draft) =>
      openCreate({
        draftId: draft.id,
        customer: { name: draft.customerName, phone: draft.customerPhone },
        initialLines: draft.items,
        initialFulfilment: draftFulfilment(draft),
      }),
    onError: (error) =>
      showNotificationToast({ message: orderErrorMessage(error), mode: 'error' }),
  })

  return { pickCustomer, forCustomer, reopen }
}
