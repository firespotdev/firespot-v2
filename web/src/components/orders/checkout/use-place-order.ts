'use client'

import { useRouter } from '@bprogress/next/app'
import { toast } from 'sonner'
import { usePaymentAuth } from '@/hooks/use-payment-auth'
import { paymentStartFailureReason } from '@/lib/utils/card-failure'
import { useDrawerStore } from '@/services/drawer'
import {
  useCreateCheckout,
  type CheckoutFulfilment,
  type CheckoutLine,
} from '@/services/orders'

/**
 * Signs the customer in if needed, prices the order on the server and opens
 * its payment page.
 */
export function usePlaceOrder() {
  const router = useRouter()
  const ensureIdentity = usePaymentAuth()
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)
  const createCheckout = useCreateCheckout()

  const placeOrder = async (input: {
    merchantId: string
    items: CheckoutLine[]
    fulfilment: CheckoutFulfilment
  }) => {
    if (!(await ensureIdentity())) return
    try {
      const checkout = await createCheckout.mutateAsync(input)
      closeAllDrawers()
      router.push(`/checkout/${encodeURIComponent(checkout.id)}`)
    } catch (error) {
      toast.error(paymentStartFailureReason(error))
    }
  }

  return { placeOrder, isPlacing: createCheckout.isPending }
}
