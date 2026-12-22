'use client'

import { useRouter } from '@bprogress/next/app'
import {
  ArrowsClockwiseIcon,
  CubeIcon,
  DownloadSimpleIcon,
  ExportIcon,
  FlagIcon,
  HeartIcon,
  InfoIcon,
  XCircleIcon,
} from '@phosphor-icons/react'
import { showNotificationToast } from '@/components/ui'
import { useAddFavorite, useFavorites, useRemoveFavorite } from '@/services/favorites'
import type { MyOrder } from '@/services/orders'
import { useOpenOrderItems } from '../../shop/order-sections'
import { OptionsSheet, type SheetOption } from '../../shop/drawers/options-sheet'
import { useOpenReceipt } from '../use-open-receipt'
import { useOrderAgain } from '../use-order-again'
import { useSwapDrawer } from '../../use-swap-drawer'

interface Props {
  order: MyOrder
  closeDrawer: () => void
}

/** The customer's "…" menu on an order. */
export function MyOrderOptionsDrawer({ order, closeDrawer }: Props) {
  const router = useRouter()
  const swapDrawer = useSwapDrawer()
  const openItems = useOpenOrderItems()
  const receipt = useOpenReceipt(order.saleId)
  const { orderAgain } = useOrderAgain(order)
  const { data: faves } = useFavorites()
  const addFave = useAddFavorite()
  const removeFave = useRemoveFavorite()
  const shopName = order.shop.name || 'the shop'
  const faved = Boolean(faves?.favorites.some((fave) => fave.id === order.shop.id))

  const toggleFave = () => {
    const mutation = faved ? removeFave : addFave
    mutation.mutate(order.shop.id, {
      onSuccess: () =>
        showNotificationToast({
          message: faved ? `${shopName} removed from Faves` : `${shopName} added to Faves`,
        }),
      onError: () => showNotificationToast({ message: 'Couldn’t update your Faves. Try again.' }),
    })
  }

  const receiptOptions: SheetOption[] =
    order.status === 'completed' && order.saleId
      ? [
          { icon: <ExportIcon />, label: 'Share receipt', onSelect: receipt.open },
          { icon: <DownloadSimpleIcon />, label: 'Download receipt', onSelect: receipt.download },
        ]
      : []

  const go = (href: string) => {
    closeDrawer()
    router.push(href)
  }
  const disputeOptions: SheetOption[] = order.dispute?.open
    ? [
        {
          icon: <FlagIcon />,
          label: 'Track dispute',
          onSelect: () => go(`/dispute?reportId=${order.dispute?.id}`),
        },
      ]
    : order.canReport
      ? [
          {
            icon: <FlagIcon />,
            label: 'Report issue',
            onSelect: () => go(`/activity/orders/${order.id}/report`),
          },
        ]
      : []

  return (
    <OptionsSheet
      closeDrawer={closeDrawer}
      groups={[
        [{ icon: <CubeIcon />, label: 'View items', onSelect: () => openItems(order.items) }],
        [
          { icon: <ArrowsClockwiseIcon />, label: 'Order again', onSelect: () => void orderAgain() },
          {
            icon: <HeartIcon weight={faved ? 'fill' : 'regular'} />,
            label: faved ? 'Remove business from Faves' : 'Add business to Faves',
            onSelect: toggleFave,
          },
          {
            icon: <InfoIcon />,
            label: `About ${shopName}`,
            onSelect: () => {
              closeDrawer()
              router.push(`/business?businessId=${encodeURIComponent(order.shop.id)}`)
            },
          },
        ],
        [
          ...receiptOptions,
          ...(order.status === 'new'
            ? [
                {
                  icon: <XCircleIcon weight="fill" />,
                  label: 'Cancel order',
                  onSelect: () => swapDrawer({ type: 'my-order-cancel', props: { order } }),
                },
              ]
            : []),
          ...disputeOptions,
        ],
      ]}
    />
  )
}
