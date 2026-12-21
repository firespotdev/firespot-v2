'use client'

import { useRouter } from '@bprogress/next/app'
import { PaymentOutcomeScreen } from '@/components/pay/payment-outcome-screen'
import { LoaderCircle } from '@/components/ui'
import { usePaymentAuth } from '@/hooks/use-payment-auth'
import { useAuthReady } from '@/services/auth'

/**
 * Behind the sign-in sheet on a checkout, which only its owner can see. If the
 * sheet is closed, this is the way back to it.
 */
export function CheckoutSignIn() {
  const router = useRouter()
  const ready = useAuthReady()
  const ensureIdentity = usePaymentAuth()

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }
  return (
    <PaymentOutcomeScreen
      emoji="🔒"
      emojiLabel="Lock"
      title="Sign in to see this order"
      message="Use the phone number you ordered with."
      actionLabel="Sign in"
      onAction={() => void ensureIdentity()}
      onOkay={() => router.push('/')}
    />
  )
}
