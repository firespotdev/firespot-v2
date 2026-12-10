import type { OrderLineView, SellerCancelReason } from '@/services/orders'

/** The seller's cancel reasons, in the order the sheet lists them. */
export const CANCEL_REASONS: Array<{ value: SellerCancelReason; label: string }> = [
  { value: 'out_of_stock', label: 'Out of stock' },
  { value: 'cant_fulfil_today', label: 'Can’t fulfil today' },
  { value: 'zone_not_covered', label: 'Delivery zone not covered' },
  { value: 'details_unclear', label: 'Order details unclear' },
  { value: 'other', label: 'Other' },
]

/** "can’t fulfil today", for sentences that follow "because". */
export const reasonPhrase = (reason?: SellerCancelReason) =>
  CANCEL_REASONS.find((r) => r.value === reason)?.label.toLowerCase()

const toKobo = (naira: number) => Math.round(naira * 100)

export interface ChangePreview {
  subtotal: number
  vat: number
  total: number
  refund: number
}

/**
 * The totals a change would give, worked out in kobo like the API does, so
 * the sheet shows the same numbers the customer will see.
 */
export function previewChange(
  order: { items: OrderLineView[]; vatRate: number; deliveryFee: number; total: number },
  quantities: number[],
): ChangePreview {
  const subtotalKobo = order.items.reduce(
    (sum, item, index) => sum + toKobo(item.unitPrice) * (quantities[index] ?? item.quantity),
    0,
  )
  const vatKobo = Math.round(subtotalKobo * order.vatRate)
  const totalKobo = subtotalKobo + vatKobo + toKobo(order.deliveryFee)
  return {
    subtotal: subtotalKobo / 100,
    vat: vatKobo / 100,
    total: totalKobo / 100,
    refund: (toKobo(order.total) - totalKobo) / 100,
  }
}
