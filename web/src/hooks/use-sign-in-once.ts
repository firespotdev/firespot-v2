'use client'

import { useEffect, useRef } from 'react'
import { useAuthReady, useAuthStore } from '@/services/auth'
import { usePaymentAuth } from './use-payment-auth'

/**
 * Asks a signed-out visitor to sign in once, when the page opens. Pass
 * `false` to hold off, for example while a link may turn out dead.
 */
export function useSignInOnce(enabled = true) {
  const ready = useAuthReady()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const ensureIdentity = usePaymentAuth()
  const asked = useRef(false)
  useEffect(() => {
    if (!enabled || !ready || isAuthenticated || asked.current) return
    asked.current = true
    void ensureIdentity()
  }, [enabled, ready, isAuthenticated, ensureIdentity])
  return isAuthenticated
}
