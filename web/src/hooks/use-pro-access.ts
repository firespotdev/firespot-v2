'use client'

import { usePlanCatalog } from '@/services/merchant-plans'

/** Whether the shop's current plan is PRO or PROMAX, as Bookings needs. */
export function useProAccess() {
  const { data: catalog, isLoading, isError, refetch } = usePlanCatalog()
  const tier = catalog?.current.effectiveTier
  return {
    hasAccess: tier === 'PRO' || tier === 'PROMAX',
    /** True until the plan is known, so callers don't act on a guess. */
    isLoading: isLoading || (!catalog && !isError),
    isError,
    retry: () => void refetch(),
  }
}
