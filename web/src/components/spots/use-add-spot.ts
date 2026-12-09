'use client'

import { useCallback } from 'react'
import { useRouter } from '@bprogress/next/app'
import { showNotificationToast } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import { usePlanCatalog } from '@/services/merchant-plans'

/**
 * Opens the add-a-spot sheet. The first spot is free; each extra one needs
 * Pro Max and its own monthly charge, confirmed in the sheet.
 */
export function useAddSpot(activeCount: number) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data: catalog } = usePlanCatalog()

  return useCallback(() => {
    if (activeCount === 0) {
      openDrawer({ type: 'spot-form' })
      return
    }
    if (catalog?.current.effectiveTier !== 'PROMAX') {
      showNotificationToast({ message: 'Extra spots need Firespot Pro Max.' })
      router.push('/plans?tier=PROMAX')
      return
    }
    const proMax = catalog.plans.find((plan) => plan.tier === 'PROMAX')
    openDrawer({ type: 'spot-form', props: { monthlyCharge: proMax?.price } })
  }, [activeCount, catalog, openDrawer, router])
}
