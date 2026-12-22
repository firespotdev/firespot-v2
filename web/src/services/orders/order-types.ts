/** Order states, the same as the API's. */
export type OrderStatus =
  | 'new'
  | 'preparing'
  | 'ready'
  | 'on_the_way'
  | 'completed'
  | 'cancelled'

export type OrderTab = 'new' | 'ongoing' | 'completed' | 'drafts' | 'cancelled'

/** A seller-created order's payment link, while it is unpaid. */
export interface PayLinkInfo {
  sentAt: string
  expiresAt: string
  /** The customer picks delivery or pickup on the link. */
  customerChooses: boolean
}

export interface OrderFulfilmentView {
  mode: 'delivery' | 'pickup'
  deliveredBy: 'self' | 'rider' | 'courier' | null
  areaName?: string
  address?: string
  spotName?: string
  /** Street, city and state of the pickup spot, for the map link. */
  spotAddress?: string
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
  /** Set while the customer has a change from the shop to answer. */
  changeDeadline?: string
  customerName?: string
  fulfilment: OrderFulfilmentView
  payLink?: PayLinkInfo
}

export interface OrderLineView {
  productId?: string
  name: string
  imageUrl?: string
  variantLabel?: string
  /** The options picked, when the product has any. */
  valueIds?: string[]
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

/** A customer's dispute on a completed order, open or settled. */
export interface OrderDisputeView {
  id: string
  category: string
  /** The reason as the customer picked it, e.g. Wrong or missing items. */
  reason: string
  description: string
  proofUrl?: string
  status: 'pending' | 'in_review' | 'resolved' | 'closed'
  open: boolean
  /** When the shop's time to refund or reply with proof ends. */
  replyBy?: string
  reply?: { note: string; proofUrl?: string; at: string }
  decision?: 'customer' | 'merchant'
  resolutionNote?: string
  resolvedAt?: string
  closedAt?: string
  reportedAt: string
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
  cancellation?: {
    by: string
    cause: string
    reason?: SellerCancelReason
    at: string
    countsAgainstShop?: boolean
  }
  refund?: { status: 'pending' | 'processed' | 'failed'; amount: number }
  changePending: boolean
  changeRequest?: OrderChangeRequest
  changeRefund?: { status: 'pending' | 'processed' | 'failed'; amount: number }
  /** Refunds the shop made after the order completed. */
  refunds: OrderSaleRefund[]
  timeline: OrderTimelineEntry[]
  saleId?: string
  /** The latest dispute on the order, if the customer ever reported it. */
  dispute?: OrderDisputeView | null
}

/** An order as the shop sees it. */
export interface ShopOrder extends OrderDetailBase {
  payout: { paystackFee: number; firespotFee: number; net: number }
  customer: { userId?: string; name?: string; phone: string; visits: number }
  pinLockedUntil?: string
  /** The rider's handover link, once the order went out with a rider. */
  riderLink?: {
    phone: string
    createdAt: string
    /** What became of the SMS to the rider; none on orders sent out earlier. */
    sms?: 'sending' | 'delivered' | 'unconfirmed' | 'failed'
  }
}

/** An order as the customer sees it. */
export interface MyOrder extends OrderDetailBase {
  shop: {
    id: string
    name?: string
    slug?: string
    imageUrl?: string
    phone?: string
    /** The shop's plan badge, or null while its plan is not verified. */
    verificationLevel?: 'PRO' | 'PROMAX' | null
  }
  handoverCode?: { pin: string; qrUrl: string }
  /** Completed, within 48 hours, and no dispute open. */
  canReport: boolean
  reportUntil?: string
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

export type SellerCancelReason =
  | 'out_of_stock'
  | 'cant_fulfil_today'
  | 'zone_not_covered'
  | 'details_unclear'
  | 'other'

export interface OrderChangeLine {
  index: number
  name: string
  from: number
  to: number
}

export interface OrderChangeRequest {
  status: 'pending' | 'accepted' | 'expired' | 'rejected' | 'withdrawn'
  deadline: string
  reason?: SellerCancelReason
  lines: OrderChangeLine[]
  subtotal: number
  vat: number
  deliveryFee: number
  total: number
  refund: number
}

export interface OrderSaleRefund {
  amount: number
  /** pending_approval, approved, pending, processing, processed, failed, rejected … */
  status: string
  reason?: string
  at?: string
}
