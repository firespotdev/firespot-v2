'use client'

import { useParams } from 'next/navigation'
import { DepositPayment } from '@/components/bookings/customer'

/** Pays the deposit that holds a booking's time. */
export default function BookingDepositPage() {
  const { id } = useParams<{ id: string }>()
  return <DepositPayment id={id} />
}
