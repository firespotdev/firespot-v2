'use client'

import { useParams } from 'next/navigation'
import { CheckoutPayment } from '@/components/orders/checkout/checkout-payment'
import { useSignInOnce } from '@/hooks/use-sign-in-once'

/** Pays for an order checkout made from "Your order". */
export default function OrderCheckoutPage() {
  const { id } = useParams<{ id: string }>()
  const isAuthenticated = useSignInOnce()
  return <CheckoutPayment id={isAuthenticated ? id : null} />
}
