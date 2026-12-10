import { differenceInMinutes, format, isToday } from 'date-fns'
import type {
  OrderFulfilmentView,
  OrderListItem,
  OrderStatus,
} from '@/services/orders'

/** NGN 14,400.00, the format on lists and details. */
export const ngn = (amount: number) =>
  `NGN ${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

/** ₦14,400 on order cards, as drawn. */
export const nairaShort = (amount: number) =>
  `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`

/** "2 minutes ago" within the hour, then the time, then the date. */
export function placedLabel(value?: string, now = new Date()): string {
  if (!value) return ''
  const at = new Date(value)
  const minutes = differenceInMinutes(now, at)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  return isToday(at) ? format(at, 'h:mm a') : format(at, 'MMM d')
}

/** "23h 58m" left to confirm, or null once the time is up. */
export function timeLeft(deadline?: string, now = new Date()): string | null {
  if (!deadline) return null
  const minutes = differenceInMinutes(new Date(deadline), now)
  if (minutes <= 0) return null
  const hours = Math.floor(minutes / 60)
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

/** True once the time has gone by, e.g. a payment link's 24 hours. */
export const hasPassed = (value?: string, now = new Date()) =>
  Boolean(value) && new Date(value ?? '').getTime() <= now.getTime()

export const itemsLabel = (count: number) =>
  `${count} item${count === 1 ? '' : 's'}`

/** "Delivering to 32 Ajose…" or "Pickup at Wuse", per state. */
export function fulfilmentLine(
  status: OrderStatus,
  fulfilment: OrderFulfilmentView,
): string {
  const done = status === 'completed'
  if (fulfilment.mode === 'pickup') {
    const place = fulfilment.spotName ?? 'the shop'
    return done ? `Picked up from ${place}.` : `Pickup at ${place}`
  }
  const where = deliveryPlace(fulfilment) || 'the customer'
  return `${done ? 'Delivered to' : 'Delivering to'} ${where}.`
}

/** The one button an ongoing order card offers, if any. */
export function nextStepLabel(order: OrderListItem): string | null {
  const { status, fulfilment } = order
  if (status === 'preparing') {
    return fulfilment.mode === 'pickup' ? 'Ready for pickup' : 'Mark as ready'
  }
  if (status === 'ready') {
    return fulfilment.mode === 'pickup' ? 'Hand over' : 'Send out for delivery'
  }
  if (status === 'on_the_way' && fulfilment.deliveredBy === 'self') {
    return 'Hand over'
  }
  return null
}

const CHANNELS: Record<string, string> = {
  card: 'Card',
  bank_transfer: 'Bank transfer',
  bank: 'Bank',
  ussd: 'USSD',
  qr: 'QR',
  apple_pay: 'Apple Pay',
  mobile_money: 'Mobile money',
}

export const channelLabel = (channel?: string) =>
  channel ? (CHANNELS[channel] ?? channel.replace(/_/g, ' ')) : 'Paystack'

/** "12 Broad Street, Lagos Island", without repeating an area the address names. */
export function deliveryPlace(fulfilment: { address?: string; areaName?: string }): string {
  const { address, areaName } = fulfilment
  if (address && areaName && address.toLowerCase().includes(areaName.toLowerCase())) {
    return address
  }
  return [address, areaName].filter(Boolean).join(', ')
}
