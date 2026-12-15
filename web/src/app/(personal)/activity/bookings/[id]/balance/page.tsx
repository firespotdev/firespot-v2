'use client'

import { useParams } from 'next/navigation'
import { BalancePayment } from '@/components/bookings/customer'

/** Pay the balance the shop asked for, from its QR or shared link. */
export default function BookingBalancePage() {
  const { id } = useParams<{ id: string }>()
  return <BalancePayment id={id} />
}
