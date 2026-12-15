'use client'

import { useParams } from 'next/navigation'
import { CollectBalanceQr } from '@/components/bookings/shop/collect-balance-qr'

/** The QR the customer scans to pay the balance the shop asked for. */
export default function CollectBalancePage() {
  const { id } = useParams<{ id: string }>()
  return <CollectBalanceQr id={id} />
}
