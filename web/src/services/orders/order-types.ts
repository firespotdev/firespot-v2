/** Order states, the same as the API's. */
export type OrderStatus =
  | 'new'
  | 'preparing'
  | 'ready'
  | 'on_the_way'
  | 'completed'
  | 'cancelled'

export type OrderTab = 'new' | 'ongoing' | 'completed' | 'cancelled'

export interface OrderFulfilmentView {
  mode: 'delivery' | 'pickup'
  deliveredBy: 'self' | 'rider' | 'courier' | null
  areaName?: string
  address?: string
  spotName?: string
  rider?: { name: string; phone: string }
  trackingNote?: string
}

export interface OrderListItem {
  id: string
  /** #001 */
  number: string
  status: OrderStatus
  itemCount: number
  imageUrl?: string
  total: number
  placedAt: string
  confirmDeadline?: string
  customerName?: string
  fulfilment: OrderFulfilmentView
}

export interface OrderLineView {
  productId?: string
  name: string
  imageUrl?: string
  variantLabel?: string
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface OrderTimelineEntry {
  type: string
  at: string
  note?: string
  actorKind?: string
}

export interface OrderHandoverView {
  method: 'qr' | 'pin' | 'no_pin' | 'auto'
  at: string
  noPin?: { reason: string; collectorName: string; photoUrl: string }
}

interface OrderDetailBase extends OrderListItem {
  items: OrderLineView[]
  subtotal: number
  vatRate: number
  vat: number
  deliveryFee: number
  paymentChannel?: string
  sentOutAt?: string
  completedAt?: string
  handover?: OrderHandoverView
  cancellation?: { by: string; cause: string; reason?: string; at: string }
  refund?: { status: 'pending' | 'processed' | 'failed'; amount: number }
  changePending: boolean
  timeline: OrderTimelineEntry[]
  saleId?: string
}

/** An order as the shop sees it. */
export interface ShopOrder extends OrderDetailBase {
  payout: { paystackFee: number; firespotFee: number; net: number }
  customer: { userId?: string; name?: string; phone: string; visits: number }
  pinLockedUntil?: string
}

/** An order as the customer sees it. */
export interface MyOrder extends OrderDetailBase {
  shop: {
    id: string
    name?: string
    slug?: string
    imageUrl?: string
    phone?: string
  }
  handoverCode?: { pin: string; qrUrl: string }
}

export interface MyOrderListItem extends OrderListItem {
  shop: MyOrder['shop']
}

export interface ShopOrderList {
  tab: OrderTab
  counts: { new: number; ongoing: number }
  orders: OrderListItem[]
}

export interface DeliveryRider {
  id: string
  name: string
  phone: string
}

export type NoPinReason =
  | 'cant_show_code'
  | 'someone_else_collecting'
  | 'phone_off'
  | 'refused'
  | 'other'
