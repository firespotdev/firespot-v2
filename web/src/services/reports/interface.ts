export type ReportCategory =
  | 'item_not_received'
  | 'item_damaged'
  | 'not_as_described'
  | 'wrong_items'
  | 'merchant_unresponsive'

export type ReportStatus = 'pending' | 'in_review' | 'resolved' | 'closed'
export type ReportDecision = 'customer' | 'merchant'

/** The categories, in the order the picker shows them. */
export const REPORT_CATEGORIES: ReadonlyArray<{
  value: ReportCategory
  label: string
}> = [
  { value: 'item_not_received', label: 'Item not received' },
  { value: 'item_damaged', label: 'Item arrived damaged' },
  { value: 'not_as_described', label: 'Not as described' },
  { value: 'wrong_items', label: 'Wrong items received' },
  { value: 'merchant_unresponsive', label: 'Merchant unresponsive' },
]

export type OrderDisputeCategory =
  | 'item_not_received'
  | 'wrong_or_missing_items'
  | 'damaged_or_not_as_described'
  | 'charged_wrong_amount'
  | 'other'

/** What can go wrong with an order, in the order the picker shows them. */
export const ORDER_DISPUTE_CATEGORIES: ReadonlyArray<{
  value: OrderDisputeCategory
  label: string
}> = [
  { value: 'item_not_received', label: 'Item not received' },
  { value: 'wrong_or_missing_items', label: 'Wrong or missing items' },
  { value: 'damaged_or_not_as_described', label: 'Damaged or not as described' },
  { value: 'charged_wrong_amount', label: 'Charged the wrong amount' },
  { value: 'other', label: 'Other' },
]

export type CategoryOption = { value: string; label: string }

export const REPORT_DESCRIPTION_MAX = 160

export const reportCategoryLabel = (value: string) =>
  [...REPORT_CATEGORIES, ...ORDER_DISPUTE_CATEGORIES].find(
    (category) => category.value === value,
  )?.label ?? value

/** The sale a report is about, as the report screens show it. */
export interface ReportSale {
  _id: string
  amount: number
  status: string
  reference?: string
  date: string
  itemCount: number
  merchant: { _id: string; businessName?: string; imageUrl?: string }
}

export interface ReportSaleContext {
  sale: ReportSale
  openReport: { _id: string; status: ReportStatus } | null
  canReport: boolean
}

export interface ReportDetails {
  _id: string
  category: string
  description: string
  proofUrl?: string
  status: ReportStatus
  decision?: ReportDecision
  resolutionNote?: string
  resolvedAt?: string
  closedAt?: string
  createdAt: string
  followUpCount: number
  nextFollowUpAt: string | null
  sale: ReportSale | null
  /** Set when the report is a dispute on an order. */
  orderId?: string
  replyBy?: string
  replied?: boolean
  merchant?: { _id: string; businessName?: string; imageUrl?: string }
}

/** A sale report sends saleId; an order dispute sends orderId. */
export type ReportTarget = { saleId: string } | { orderId: string }

export type CreateReportPayload = ReportTarget & {
  category: string
  description: string
  proof?: File
}
