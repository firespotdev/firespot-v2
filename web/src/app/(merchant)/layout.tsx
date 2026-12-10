'use client'

import { useEffect } from 'react'
import { useRouter } from '@bprogress/next/app'
import {
  SERVER_UNREACHABLE_MESSAGE,
  useAuthStore,
  useAuthReady,
  useWaitingForServer,
} from '@/services/auth'
import { isTokenExpired } from '@/lib/utils/auth-redirect'
import { LoadingPage } from '@/components/layout/LoadingPage'
import { MerchantBottomNav } from '@/components/layout/merchant-bottom-nav'

/**
 * Merchant (business) zone. Requires an established business — a personal-only
 * account is redirected to /home. This is the single place that keeps
 * personal users out of the business surfaces (dashboard, sales, insights).
 */
export default function MerchantLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const ready = useAuthReady()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const token = useAuthStore((s) => s.token)
  const user = useAuthStore((s) => s.user)
  const onboardingCompleted = useAuthStore((s) => s.onboardingCompleted)
  const logout = useAuthStore((s) => s.logout)
  const setActiveProfileMode = useAuthStore((s) => s.setActiveProfileMode)
  const waitingForServer = useWaitingForServer()

  const hasValidSession =
    isAuthenticated && !!token && !isTokenExpired(token)
  const canRenderMerchant =
    ready &&
    hasValidSession &&
    onboardingCompleted &&
    user?.role === 'merchant'

  useEffect(() => {
    if (!ready || waitingForServer) return
    if (!isAuthenticated || !token || isTokenExpired(token)) {
      if (token && isTokenExpired(token)) logout()
      // Come back here after login, e.g. to an order QR's hand-over link.
      const here = window.location.pathname + window.location.search
      router.replace(`/login?redirect=${encodeURIComponent(here)}`)
      return
    }
    if (!onboardingCompleted) {
      router.replace('/onboarding')
      return
    }
    // Personal-only accounts have no business to manage here.
    if (user?.role !== 'merchant') {
      router.replace('/home')
      return
    }
    setActiveProfileMode('merchant')
  }, [
    ready,
    waitingForServer,
    isAuthenticated,
    token,
    user,
    onboardingCompleted,
    router,
    logout,
    setActiveProfileMode,
  ])

  if (waitingForServer) {
    return <LoadingPage message={SERVER_UNREACHABLE_MESSAGE} />
  }

  if (!canRenderMerchant) {
    return <div className="h-dvh bg-[#F4F6F8]" />
  }

  return (
    <>
      {children}
      <MerchantBottomNav />
    </>
  )
}
