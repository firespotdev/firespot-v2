'use client'

import { useAuthStore } from '@/services/auth'
import { useCustomerActions } from '@/services/customer-actions'
import { useDrawerStore } from '@/services/drawer'
import { CustomerActionRows } from './customer-action-rows'
import { OrderNeedsYouRows, useOpenOrders } from './order-needs-you-rows'

export function NeedsYouSection() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const { data, isLoading, isError } = useCustomerActions(isAuthenticated)
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const actions = data?.data || []
  const orders = useOpenOrders(isAuthenticated).slice(0, 3)
  const shownActions = actions.slice(0, Math.max(0, 3 - orders.length))

  if (!isAuthenticated || (orders.length === 0 && (isLoading || isError || actions.length === 0))) {
    return null
  }

  return (
    <section className="mb-6 rounded-[16px] border-2 border-[#F1F1F1] bg-white p-4 shadow-[0px_4px_8px_0px_#0000000A]">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[14px] font-bold text-black">Needs you</h3>
        {actions.length > shownActions.length && (
          <button
            type="button"
            onClick={() => openDrawer({ type: 'customer-actions' })}
            className="text-xs font-medium text-black underline underline-offset-3"
          >
            View all
          </button>
        )}
      </div>

      <div className="divide-y divide-[#F1F1F1]">
        <OrderNeedsYouRows orders={orders} />
        {shownActions.length > 0 && (
          <div className={orders.length > 0 ? 'pt-2.5' : undefined}>
            <CustomerActionRows actions={shownActions} />
          </div>
        )}
      </div>
    </section>
  )
}
