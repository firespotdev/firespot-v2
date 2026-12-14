'use client'

import { useAuthStore } from '@/services/auth'
import { useCustomerActions } from '@/services/customer-actions'
import { useDrawerStore } from '@/services/drawer'
import { Button } from '@/components/ui'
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
    <section className="mb-6 rounded-[16px] bg-linear-to-br from-[#FB5012]/45 to-[#D72483]/45 p-1 shadow-[0px_4px_8px_0px_#0000000A]">
      <div className="rounded-[12px] bg-white p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] leading-4.75 font-bold text-black">Needs you</h3>
          {actions.length > shownActions.length && (
            <Button
              type="button"
              variant="link"
              onClick={() => openDrawer({ type: 'customer-actions' })}
              className="h-auto w-auto p-0 text-[12px] leading-4 font-medium text-black underline underline-offset-3"
            >
              View all
            </Button>
          )}
        </div>

        <div className="my-3 h-px bg-[#F3F4F6]" />

        <div className="space-y-2">
          <OrderNeedsYouRows orders={orders} />
          {shownActions.length > 0 && <CustomerActionRows actions={shownActions} />}
        </div>
      </div>
    </section>
  )
}
