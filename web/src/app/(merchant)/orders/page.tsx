'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'
import {
  Button,
  EmptyState,
  FilterCapsule,
  Input,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import { useStartOrder } from '@/components/orders/create/use-start-order'
import { DraftOrderCard } from '@/components/orders/shop/draft-order-card'
import { OrderListCard } from '@/components/orders/shop/order-list-card'
import { orderErrorMessage } from '@/components/orders/shop/order-errors'
import { OrdersTopBar } from '@/components/orders/shop/orders-top-bar'
import { useCancelFromList } from '@/components/orders/shop/use-cancel-from-list'
import { useShopListAction } from '@/components/orders/shop/use-shop-list-action'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useArchiveDraft, useShopOrders, type OrderTab } from '@/services/orders'
import { useUserProfile } from '@/services/users'

const CHIPS: OrderTab[] = ['new', 'ongoing', 'completed', 'drafts', 'cancelled']

const isTab = (value: string | null): value is OrderTab =>
  CHIPS.includes(value as OrderTab)

const SUMMARY: Record<OrderTab, (n: number) => string> = {
  new: (n) => `${n} new order${n === 1 ? '' : 's'} . Confirm availability`,
  ongoing: (n) => `${n} ongoing order${n === 1 ? '' : 's'} . Update status accordingly`,
  completed: (n) => `${n} complete order${n === 1 ? '' : 's'} . Tap to see details`,
  drafts: (n) => `${n} draft order${n === 1 ? '' : 's'} . Complete order creation`,
  cancelled: (n) => `${n} cancelled order${n === 1 ? '' : 's'} . Tap to see details`,
}

const EMPTY: Record<OrderTab, string> = {
  new: 'No new orders yet . Share your shop link',
  ongoing: 'No ongoing orders yet',
  completed: 'No completed orders yet',
  drafts: 'No draft orders',
  cancelled: 'No cancelled orders',
}

const NEXT_TAB: Record<OrderTab, OrderTab> = {
  new: 'ongoing',
  ongoing: 'completed',
  completed: 'drafts',
  drafts: 'cancelled',
  cancelled: 'new',
}

/** The white pill under the list: "View ongoing orders", "Copy shop link". */
const FOOT_PILL =
  'h-11 w-full rounded-xl border border-[#F4F6F8] bg-white text-[13px] leading-4.5 font-medium text-[#6B7280] shadow-[0_4px_8px_0_#0000000A] hover:bg-white'

const CHIP =
  'h-9 shrink-0 border-0 px-4 text-[10px] leading-4 font-bold tracking-[1px] shadow-none'

export default function OrdersPage() {
  return (
    <Suspense>
      <OrdersScreen />
    </Suspense>
  )
}

function OrdersScreen() {
  const close = useSafeBack('/profile')
  const router = useRouter()
  const asked = useSearchParams().get('tab')
  const [tab, setTab] = useState<OrderTab>(isTab(asked) ? asked : 'new')
  // Sending a payment link lands here with ?tab=drafts, even when open.
  const [seenAsked, setSeenAsked] = useState(asked)
  if (asked !== seenAsked) {
    setSeenAsked(asked)
    if (isTab(asked)) setTab(asked)
  }
  const startOrder = useStartOrder()
  const archive = useArchiveDraft()
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const { data, isPending, isError, refetch } = useShopOrders(tab, query.trim() || undefined)
  const { run, busyId } = useShopListAction()
  const cancel = useCancelFromList()
  const { data: profile } = useUserProfile()
  const orders = data?.orders ?? []
  const emptyNew = tab === 'new' && orders.length === 0 && !query

  const pickChip = (chip: OrderTab) => setTab(chip)

  const archiveDraft = (id: string) =>
    archive.mutate(id, {
      onSuccess: () => showNotificationToast({ message: 'Draft archived. Its link no longer works.' }),
      onError: (error) =>
        showNotificationToast({ message: orderErrorMessage(error), mode: 'error' }),
    })

  const copyShopLink = async () => {
    if (!profile?.id) return
    const url = `${window.location.origin}/business?businessId=${encodeURIComponent(profile.id)}`
    try {
      await navigator.clipboard.writeText(url)
      showNotificationToast({ message: 'Shop link copied' })
    } catch {
      showNotificationToast({ message: 'Could not copy the link' })
    }
  }

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrdersTopBar onClose={close} onNewOrder={startOrder.pickCustomer} />

        <div className="flex flex-1 flex-col gap-4 px-3 pt-4 pb-10">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            Orders
          </h1>

          <div className="-mr-3 flex gap-2 overflow-x-auto pr-3 [scrollbar-width:none]">
            {searching ? (
              <div className="flex w-full items-center gap-2">
                <Input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Order number or customer"
                  className="h-9 rounded-full bg-white"
                  aria-label="Search orders"
                />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Close search"
                  onClick={() => {
                    setQuery('')
                    setSearching(false)
                  }}
                  className="size-9 shrink-0 rounded-full p-0"
                >
                  <XIcon className="size-4" />
                </Button>
              </div>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Search orders"
                  onClick={() => setSearching(true)}
                  className="size-9 shrink-0 rounded-[20px] border border-[#EBEBEB] bg-[#E6E8EB]/60 p-0 hover:bg-[#E6E8EB]"
                >
                  <MagnifyingGlassIcon weight="bold" className="size-4 text-black" />
                </Button>
                {CHIPS.map((chip) => (
                  <FilterCapsule
                    key={chip}
                    label={chip.toUpperCase()}
                    isActive={tab === chip}
                    onClick={() => pickChip(chip)}
                    className={
                      tab === chip
                        ? CHIP
                        : `${CHIP} bg-[#E5E7EB]/60 text-black hover:bg-[#E5E7EB]`
                    }
                  />
                ))}
              </>
            )}
          </div>

          <div className="h-px bg-[#F1F1F1]" />

          {isPending ? (
            <div className="flex flex-1 items-center justify-center py-20">
              <LoaderCircle innerBg="#F8F9FA" />
            </div>
          ) : isError ? (
            <EmptyState
              emoji="⚠️"
              title="Couldn't load orders"
              details="Check your connection and try again."
              cta={<Button onClick={() => void refetch()}>Try again</Button>}
            />
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p
                  className={`text-[12px] leading-4 font-medium text-[#6B7280] ${orders.length === 0 ? 'text-center' : ''}`}
                >
                  {orders.length === 0
                    ? query
                      ? 'No orders match your search'
                      : EMPTY[tab]
                    : SUMMARY[tab](orders.length)}
                </p>
                {orders.map((order) =>
                  tab === 'drafts' ? (
                    <DraftOrderCard
                      key={order.id}
                      order={order}
                      busy={
                        (archive.isPending && archive.variables === order.id) ||
                        (startOrder.reopen.isPending && startOrder.reopen.variables === order.id)
                      }
                      onArchive={() => archiveDraft(order.id)}
                      onCreate={() => startOrder.reopen.mutate(order.id)}
                    />
                  ) : (
                  <OrderListCard
                    key={order.id}
                    order={order}
                    busy={busyId === order.id || cancel.busyId === order.id}
                    onCancel={cancel.open}
                    onAction={(picked) => run(picked, () => router.push(`/orders/${picked.id}`))}
                  />
                  ),
                )}
              </div>

              {emptyNew ? (
                <Button type="button" variant="ghost" onClick={() => void copyShopLink()} className={FOOT_PILL}>
                  Copy shop link
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setTab(NEXT_TAB[tab])}
                  className={FOOT_PILL}
                >
                  View {NEXT_TAB[tab]} orders
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
