'use client'

import { ArrowCounterClockwiseIcon, CubeIcon, XCircleIcon } from '@phosphor-icons/react'
import { useDrawerStore } from '@/services/drawer'
import type { ShopOrder } from '@/services/orders'
import { useOpenOrderItems } from '../order-sections'
import { refundableLeft } from '../order-refunds'
import { OptionsSheet, type SheetOption } from './options-sheet'

interface Props {
  order: ShopOrder
  closeDrawer: () => void
}

/** The shop's "…" menu on an order: items, and cancel or refund when allowed. */
export function ShopOrderOptionsDrawer({ order, closeDrawer }: Props) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const openItems = useOpenOrderItems()
  const cancellable = ['new', 'preparing', 'ready'].includes(order.status)
  const refundable = order.status === 'completed' && refundableLeft(order) > 0
  const actions: SheetOption[] = [
    ...(cancellable
      ? [
          {
            icon: <XCircleIcon weight="fill" />,
            label: 'Cancel order',
            onSelect: () => openDrawer({ type: 'order-cancel', props: { order } }),
          },
        ]
      : []),
    ...(refundable
      ? [
          {
            icon: <ArrowCounterClockwiseIcon />,
            label: 'Refund',
            onSelect: () => openDrawer({ type: 'order-refund', props: { order } }),
          },
        ]
      : []),
  ]
  return (
    <OptionsSheet
      closeDrawer={closeDrawer}
      groups={[
        [{ icon: <CubeIcon />, label: 'View items', onSelect: () => openItems(order.items) }],
        actions,
      ]}
    />
  )
}
