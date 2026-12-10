'use client'

import { Plus, X } from 'lucide-react'
import { Button, TabSwitch, showNotificationToast } from '@/components/ui'

type Section = 'orders' | 'bookings'

const SECTIONS: Array<{ label: string; value: Section }> = [
  { label: 'ORDERS', value: 'orders' },
  { label: 'BOOKINGS', value: 'bookings' },
]

const comingSoon = () => showNotificationToast({ message: 'Coming soon' })

/** Plus, the Orders | Bookings switch and Close, as on Figma's Orders screens. */
export function OrdersTopBar({
  onClose,
  onNewOrder,
}: {
  onClose: () => void
  onNewOrder: () => void
}) {
  return (
    <header className="flex h-13 items-center justify-between bg-white p-2">
      <Button
        type="button"
        variant="ghost"
        aria-label="New order"
        onClick={onNewOrder}
        className="size-9 shrink-0 p-0 text-black hover:bg-transparent"
      >
        <Plus className="size-6" />
      </Button>

      <TabSwitch
        value="orders"
        onChange={(value) => value === 'bookings' && comingSoon()}
        options={SECTIONS}
        maxW="max-w-[177px]"
        className="mx-auto"
        inactiveClassName="text-black font-bold"
      />

      <Button
        type="button"
        variant="ghost"
        aria-label="Close"
        onClick={onClose}
        className="size-9 shrink-0 p-0 text-black hover:bg-transparent"
      >
        <X className="size-6" />
      </Button>
    </header>
  )
}
