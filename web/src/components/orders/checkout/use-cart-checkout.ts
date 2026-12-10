'use client'

import { useRouter } from '@bprogress/next/app'
import { useQueryClient } from '@tanstack/react-query'
import { useDrawerStore } from '@/services/drawer'
import {
  CheckoutApi,
  cartLines,
  checkoutChoicesKey,
  useCheckoutChoices,
} from '@/services/orders'
import { usePurchaseCartStore } from '@/services/pay/purchaseCartSlice'

/**
 * Checkout from a shop page. A shop that takes orders and is paid online
 * opens "Your order" to choose delivery or pickup; any other shop goes to
 * its pay page, as before.
 */
export function useCartCheckout(merchantId: string, serialNumber?: string) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)
  const items = usePurchaseCartStore((state) => state.items)
  const { data: choices } = useCheckoutChoices(merchantId, cartLines(items))

  const openPayPage = () => {
    if (!serialNumber) return
    closeAllDrawers()
    router.push(`/pay/${encodeURIComponent(serialNumber)}?checkout=cart`)
  }

  /** Reads the cart at click time, so it works right after adding an item. */
  const checkout = async () => {
    const lines = cartLines(usePurchaseCartStore.getState().items)
    if (!lines || !serialNumber) return openPayPage()
    try {
      const latest = await queryClient.fetchQuery({
        queryKey: checkoutChoicesKey(merchantId, lines),
        queryFn: () => CheckoutApi.choices(merchantId, lines),
        staleTime: 30_000,
      })
      if (!latest.takesOrders || !latest.canPayOnline) return openPayPage()
      openDrawer({
        type: 'order-summary',
        direction: 'bottom',
        props: { merchantId, serialNumber },
      })
    } catch {
      openPayPage()
    }
  }

  const deliveryAvailable = Boolean(
    choices?.takesOrders && choices.canPayOnline && choices.delivery,
  )

  return { checkout, deliveryAvailable }
}
