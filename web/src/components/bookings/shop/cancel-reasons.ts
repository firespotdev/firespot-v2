import type { ShopCancelReason } from '@/services/bookings'

/** "because the stylist isn’t available", after the shop's name and booking. */
export const CANCEL_BECAUSE: Record<ShopCancelReason, string> = {
  not_available: ' because the stylist isn’t available',
  fully_booked: ' because they’re fully booked that day',
  service_dropped: ' because they no longer offer this service',
  customer_asked: ' as you asked',
  other: '',
}

/** "Stylist not available": the timeline line under Cancelled by the shop. */
export const CANCEL_REASON_LINE: Record<ShopCancelReason, string> = {
  not_available: 'Stylist not available',
  fully_booked: 'Fully booked that day',
  service_dropped: 'Service not offered any more',
  customer_asked: 'You asked to cancel',
  other: '',
}
