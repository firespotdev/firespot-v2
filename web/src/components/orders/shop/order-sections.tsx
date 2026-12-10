'use client'

import { CaretRightIcon, ChatsCircleIcon, PhoneIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import type { OrderLineView, ShopOrder } from '@/services/orders'
import { DetailRow, OrderSection, RingAvatar, RoundIconLink } from './order-card-parts'
import { itemsLabel, ngn, placedLabel } from './order-format'
import { OrderThumb } from './order-list-card'
import { useSwapDrawer } from '../use-swap-drawer'
import { refundedTotal, shopTakeHome } from './order-refunds'

export { OrderSection } from './order-card-parts'

export function useOpenOrderItems() {
  const swapDrawer = useSwapDrawer()
  return (items: OrderLineView[]) =>
    swapDrawer({
      type: 'sale-items',
      props: {
        items: items.map((item) => ({
          productId: item.productId ?? '',
          productName: item.name,
          productImageUrl: item.imageUrl,
          price: item.unitPrice,
          quantity: item.quantity,
          selectedVariant: item.variantLabel ? { label: item.variantLabel } : undefined,
        })),
      },
    })
}

/** ORDER #001 · 2 items . 2 minutes ago, opening the items. */
export function OrderItemsRow({
  order,
  onOpen,
}: {
  order: Pick<ShopOrder, 'number' | 'itemCount' | 'placedAt' | 'imageUrl' | 'items'>
  /** Replaces the items list, e.g. the shop reviewing a new order. */
  onOpen?: () => void
}) {
  const openItems = useOpenOrderItems()
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onOpen ?? (() => openItems(order.items))}
      className="flex h-15 w-full items-center gap-2 rounded-none border-b border-[#F1F1F1] p-3 text-left hover:bg-white"
    >
      <OrderThumb src={order.imageUrl} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[13px] leading-4.5 font-bold text-[#111827] uppercase">
          Order {order.number}
        </span>
        <span className="text-[12px] leading-4 font-medium text-[#6B7280]">
          {itemsLabel(order.itemCount)} . {placedLabel(order.placedAt)}
        </span>
      </span>
      <CaretRightIcon weight="bold" className="size-4 text-[#BDBDBD]" aria-hidden />
    </Button>
  )
}

/** Subtotal, VAT and delivery, the shared top of both money cards. */
export function OrderCharges({ order }: { order: Pick<ShopOrder, 'subtotal' | 'vat' | 'vatRate' | 'deliveryFee' | 'fulfilment'> }) {
  const pickup = order.fulfilment.mode === 'pickup'
  return (
    <>
      <DetailRow label="Subtotal">{ngn(order.subtotal)}</DetailRow>
      <DetailRow label={`VAT (${+(order.vatRate * 100).toFixed(2)}%)`}>{ngn(order.vat)}</DetailRow>
      <DetailRow label={pickup ? 'Pickup' : 'Delivery'}>
        {pickup ? 'Free' : ngn(order.deliveryFee)}
      </DetailRow>
      <div className="h-px bg-[#F1F1F1]" />
    </>
  )
}

/** "Refunded NGN 4,300.00" in orange, when any money went back. */
export function RefundedRow({ amount }: { amount: number }) {
  return (
    <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#FF8D28]">
      <span>Refunded</span>
      <span>{ngn(amount)}</span>
    </div>
  )
}

/** The order line, the totals, and what the shop takes home. */
export function OrderMoneySection({ order }: { order: ShopOrder }) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const openFees = () => openDrawer({ type: 'order-fees', props: { order } })
  const cancelled = order.status === 'cancelled'
  const refunded = refundedTotal(order)
  const canModify = order.status === 'new' && !order.changePending
  const review = () => openDrawer({ type: 'order-review-selection', props: { order } })
  return (
    <OrderSection title="Order details">
      <OrderItemsRow order={order} onOpen={canModify ? review : undefined} />
      <div className="flex flex-col gap-3 px-3 pt-3 pb-5">
        <OrderCharges order={order} />
        <div className="flex flex-col gap-2">
          {cancelled ? (
            <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#111827]">
              <span>Refunded</span>
              <span>{ngn(refunded)}</span>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              onClick={openFees}
              className="flex h-6 justify-between px-0 py-0.5 text-[14px] leading-4.5 font-bold text-[#111827] hover:bg-transparent"
            >
              <span>Total paid</span>
              <span className="flex items-center gap-0.5">
                {ngn(order.total)}
                <CaretRightIcon weight="bold" className="size-4" aria-hidden />
              </span>
            </Button>
          )}
          {!cancelled && refunded > 0 && <RefundedRow amount={refunded} />}
          <div className="flex h-6 items-center justify-between text-[14px] leading-4.5 font-bold text-[#24C166]">
            <span>You’ll get</span>
            <span>{cancelled ? ngn(0) : `+ ${ngn(shopTakeHome(order))}`}</span>
          </div>
        </div>
        <div className="h-px bg-[#F1F1F1]" />
        <Button
          type="button"
          variant="link"
          onClick={openFees}
          className="h-3.5 p-0 text-[11px] leading-3.5 font-medium text-[#9CA3AF] underline"
        >
          Learn more about fees and pricing
        </Button>
      </div>
    </OrderSection>
  )
}

/** A person row: ring avatar, name, a grey line, chat and call. */
export function PersonRow({
  name,
  line,
  phone,
  chatHref,
  onChat,
  photo,
}: {
  name: string
  line: string
  phone?: string
  chatHref?: string
  /** Opens a chat in the app instead of following chatHref. */
  onChat?: () => void
  photo?: string
}) {
  return (
    <div className="flex items-center gap-2 p-3">
      <RingAvatar name={name} src={photo} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] leading-5 font-bold text-black">{name}</p>
        <p className="truncate text-[12px] leading-4 font-medium text-black/50">{line}</p>
      </div>
      {onChat ? (
        <Button
          type="button"
          variant="ghost"
          aria-label={`Message ${name}`}
          onClick={onChat}
          className="size-9 shrink-0 rounded-3xl border border-[#EBEBEB] bg-[#F1F1F1] p-0 text-black hover:bg-[#E9EBED] [&>svg]:size-5"
        >
          <ChatsCircleIcon />
        </Button>
      ) : (
        chatHref && (
          <RoundIconLink href={chatHref} label={`Message ${name}`}>
            <ChatsCircleIcon />
          </RoundIconLink>
        )
      )}
      {phone && (
        <RoundIconLink href={`tel:${phone}`} label={`Call ${name}`}>
          <PhoneIcon />
        </RoundIconLink>
      )}
    </div>
  )
}

export function OrderCustomerSection({ order }: { order: ShopOrder }) {
  const { customer } = order
  const visits = customer.visits <= 1 ? 'First order' : `Visited ${customer.visits} times`
  return (
    <OrderSection title="Customer">
      <PersonRow
        name={customer.name ?? customer.phone}
        line={visits}
        phone={customer.phone}
        chatHref="/messages"
      />
    </OrderSection>
  )
}
