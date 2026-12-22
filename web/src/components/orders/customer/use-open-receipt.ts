'use client'

import { showNotificationToast } from '@/components/ui'
import { useSwapDrawer } from '../use-swap-drawer'
import { useCustomerHistory } from '@/services/sales/hooks'

/** The receipt is the sale written when the order was handed over. */
export function useOpenReceipt(saleId?: string) {
  const { data: history, isFetching } = useCustomerHistory()
  const swapDrawer = useSwapDrawer()
  const show = (downloadOnOpen: boolean) => {
    const sale = history?.find((entry) => entry._id === saleId)
    if (!sale) {
      showNotificationToast({ message: 'Your receipt isn’t ready yet. Try again in a moment.' })
      return
    }
    swapDrawer({ type: 'activity-details', props: { sale, downloadOnOpen } })
  }
  return {
    open: () => show(false),
    download: () => show(true),
    loading: isFetching && !history,
  }
}
