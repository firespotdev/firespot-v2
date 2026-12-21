'use client'

import { useParams } from 'next/navigation'
import { CheckoutPayment } from '@/components/orders/checkout/checkout-payment'
import { CheckoutSignIn } from '@/components/orders/checkout/checkout-sign-in'
import { useSignInOnce } from '@/hooks/use-sign-in-once'

/** Pays for an order checkout made from "Your order". */
export default function OrderCheckoutPage() {
  const { id } = useParams<{ id: string }>()
  const isAuthenticated = useSignInOnce()
  if (!isAuthenticated) return <CheckoutSignIn />
  return <CheckoutPayment id={id} />
}
