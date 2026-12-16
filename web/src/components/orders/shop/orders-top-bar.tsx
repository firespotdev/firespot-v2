'use client'

import { Plus, X } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { Button, TabSwitch } from '@/components/ui'
import { useProAccess } from '@/hooks/use-pro-access'

type Section = 'orders' | 'bookings'

const SECTIONS: Array<{ label: string; value: Section }> = [
  { label: 'ORDERS', value: 'orders' },
  { label: 'BOOKINGS', value: 'bookings' },
]

const HREF: Record<Section, string> = {
  orders: '/orders',
  bookings: '/bookings',
}

/** Plus, the Orders | Bookings switch and Close, as on Figma's Orders screens. */
export function OrdersTopBar({
  onClose,
  onNewOrder,
  section = 'orders',
}: {
  onClose: () => void
  /** Leave out where there's nothing to create yet, as on Bookings. */
  onNewOrder?: () => void
  section?: Section
}) {
  const router = useRouter()
  const { hasAccess } = useProAccess()
  const switchTo = (value: Section) => {
    if (value === section) return
    // Bookings is PRO and up; a lower plan goes to Plans, as the menu does.
    if (value === 'bookings' && !hasAccess) {
      router.push('/plans?back=/orders')
      return
    }
    router.replace(HREF[value])
  }
  return (
    <header className="flex h-13 items-center justify-between bg-white p-2">
      {onNewOrder ? (
        <Button
          type="button"
          variant="ghost"
          aria-label="New order"
          onClick={onNewOrder}
          className="size-9 shrink-0 p-0 text-black hover:bg-transparent"
        >
          <Plus className="size-6" />
        </Button>
      ) : (
        <span className="size-9 shrink-0" aria-hidden />
      )}

      <TabSwitch
        value={section}
        onChange={switchTo}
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
