'use client'

import { showNotificationToast } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import { useCustomerHistory } from '@/services/sales/hooks'

/** The receipt is the sale written when the order was handed over. */
export function useOpenReceipt(saleId?: string) {
  const { data: history, isFetching } = useCustomerHistory()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const open = () => {
    const sale = history?.find((entry) => entry._id === saleId)
    if (!sale) {
      showNotificationToast({ message: 'Your receipt isn’t ready yet. Try again in a moment.' })
      return
    }
    openDrawer({ type: 'activity-details', props: { sale } })
  }
  return { open, loading: isFetching && !history }
}
