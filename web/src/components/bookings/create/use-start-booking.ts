'use client'

import type { Customer } from '@/services/customers/customersApi'
import { useDrawerStore } from '@/services/drawer'

/**
 * Opens Create booking from "Who is this booking for?", as the customer's
 * options link it. Each step replaces the last sheet instead of stacking.
 */
export function useStartBooking() {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)

  const forCustomer = (customer: Customer) => {
    closeAllDrawers()
    openDrawer({ type: 'create-booking', direction: 'bottom', props: { customer } })
  }

  const pickCustomer = () => {
    closeAllDrawers()
    openDrawer({
      type: 'customer-select',
      direction: 'bottom',
      props: {
        title: 'Who is this booking for?',
        showSkip: true,
        onSelect: forCustomer,
      },
    })
  }

  return { pickCustomer, forCustomer }
}
