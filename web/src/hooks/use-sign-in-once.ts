'use client'

import { useEffect, useRef } from 'react'
import { useAuthReady, useAuthStore } from '@/services/auth'
import { usePaymentAuth } from './use-payment-auth'

/** Asks a signed-out visitor to sign in once, when the page opens. */
export function useSignInOnce() {
  const ready = useAuthReady()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const ensureIdentity = usePaymentAuth()
  const asked = useRef(false)
  useEffect(() => {
    if (!ready || isAuthenticated || asked.current) return
    asked.current = true
    void ensureIdentity()
  }, [ready, isAuthenticated, ensureIdentity])
  return isAuthenticated
}
