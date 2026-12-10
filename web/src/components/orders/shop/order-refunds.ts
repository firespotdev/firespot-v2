import type { OrderSaleRefund } from '@/services/orders'

/** Refund states that never sent money back. */
const DROPPED = new Set(['failed', 'rejected'])

const live = (refunds: OrderSaleRefund[] = []) =>
  refunds.filter((refund) => !DROPPED.has(refund.status))

/** Money the shop has refunded or is refunding on a completed order. */
export const refundedAfterSale = (order: { refunds?: OrderSaleRefund[] }) =>
  live(order.refunds).reduce((sum, refund) => sum + refund.amount, 0)

/** What can still be refunded on a completed order. */
export const refundableLeft = (order: { total: number; refunds?: OrderSaleRefund[] }) =>
  Math.max(0, Math.round((order.total - refundedAfterSale(order)) * 100) / 100)

/** The total refunded on an order, whichever way it happened. */
export function refundedTotal(order: {
  status: string
  total: number
  refund?: { amount: number }
  changeRefund?: { amount: number }
  refunds?: OrderSaleRefund[]
}): number {
  const change = order.changeRefund?.amount ?? 0
  if (order.status === 'cancelled') return (order.refund?.amount ?? order.total) + change
  return change + refundedAfterSale(order)
}

/**
 * What the shop keeps from a completed order. Refunds after the sale come out of
 * the payout; a change refund is already in it, as the total went down.
 */
export const shopTakeHome = (order: {
  payout: { net: number }
  refunds?: OrderSaleRefund[]
}) => Math.max(0, Math.round((order.payout.net - refundedAfterSale(order)) * 100) / 100)
