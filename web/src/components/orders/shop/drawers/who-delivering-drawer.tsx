'use client'

import { PlusIcon } from '@phosphor-icons/react'
import { ActionList, ActionListItem, LoaderCircle, TagFooter, showNotificationToast } from '@/components/ui'
import { RingAvatar } from '../order-card-parts'
import {
  ShopOrdersApi,
  useDeliveryRiders,
  useShopOrderAction,
  type ShopOrder,
} from '@/services/orders'
import { orderErrorMessage } from '../order-errors'
import { SheetHeader } from './sheet-header'
import { useSwapDrawer } from '../../use-swap-drawer'

interface Props {
  order: ShopOrder
  /** Mark the order ready once a rider is chosen (from the footer button). */
  thenReady?: boolean
  closeDrawer: () => void
}

type Choice = { by: 'self' } | { by: 'rider'; riderId: string }

const localPhone = (phone: string) =>
  phone.startsWith('+234') ? `0${phone.slice(4)}`.replace(/(\d{4})(\d{3})(\d{4})/, '$1 $2 $3') : phone

/** Delivery via: the shop itself or one of its saved riders. */
export function WhoDeliveringDrawer({ order, thenReady, closeDrawer }: Props) {
  const swapDrawer = useSwapDrawer()
  const { data: riders, isPending } = useDeliveryRiders()
  const choose = useShopOrderAction(async (choice: Choice) => {
    const updated = await ShopOrdersApi.chooseDelivery(order.id, choice)
    return thenReady ? ShopOrdersApi.markReady(order.id) : updated
  })
  const who = order.customer.name?.split(' ')[0] ?? 'the customer'

  const pick = (choice: Choice) =>
    choose.mutate(choice, {
      onSuccess: () => {
        showNotificationToast({ message: thenReady ? 'Marked as ready' : 'Delivery via saved' })
        closeDrawer()
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })

  return (
    <div className="flex flex-col bg-[#F4F6F8] px-3 font-satoshi">
      <SheetHeader
        title="Who’s delivering?"
        subtitle={`We’ll send ${who} the rider’s number`}
        onClose={closeDrawer}
      />
      {isPending ? (
        <div className="flex justify-center py-10">
          <LoaderCircle innerBg="#F4F6F8" />
        </div>
      ) : (
        <ActionList>
          <ActionListItem
            icon={<RingAvatar name="You" />}
            title="I’ll deliver it myself"
            subtitle="Customer gets your business number"
            disabled={choose.isPending}
            onClick={() => pick({ by: 'self' })}
          />
          {(riders ?? []).map((rider) => (
            <ActionListItem
              key={rider.id}
              icon={<RingAvatar name={rider.name} />}
              title={rider.name}
              subtitle={localPhone(rider.phone)}
              disabled={choose.isPending}
              onClick={() => pick({ by: 'rider', riderId: rider.id })}
            />
          ))}
          <ActionListItem
            icon={
              <span className="flex size-9 items-center justify-center">
                <span className="flex size-6 items-center justify-center rounded-full bg-[#0075FF] text-white">
                  <PlusIcon weight="bold" className="size-3" />
                </span>
              </span>
            }
            title={<span className="text-[#0075FF]">Add a rider</span>}
            trailing={null}
            onClick={() =>
              swapDrawer({
                type: 'add-delivery-rider',
                props: {
                  // This sheet is closed by then, so the choice can't wait on it.
                  onAdded: (riderId: string) =>
                    choose
                      .mutateAsync({ by: 'rider', riderId })
                      .then(() => showNotificationToast({ message: thenReady ? 'Marked as ready' : 'Delivery via saved' }))
                      .catch((error: unknown) => showNotificationToast({ message: orderErrorMessage(error) })),
                  onBack: () => swapDrawer({ type: 'who-delivering', props: { order, thenReady } }),
                },
              })
            }
          />
        </ActionList>
      )}
      <TagFooter className="pt-6 pb-6" />
    </div>
  )
}
