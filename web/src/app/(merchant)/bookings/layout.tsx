'use client'

import { useEffect } from 'react'
import { useRouter } from '@bprogress/next/app'
import { Button, EmptyState, LoaderCircle } from '@/components/ui'
import { useProAccess } from '@/hooks/use-pro-access'

/** Bookings is PRO and up: a shop on a lower plan is sent to Plans. */
export default function BookingsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const { hasAccess, isLoading, isError, retry } = useProAccess()

  useEffect(() => {
    if (!isLoading && !isError && !hasAccess) router.replace('/plans?back=/orders')
  }, [hasAccess, isError, isLoading, router])

  if (isError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F5F6F8] px-4">
        <EmptyState
          emoji="📅"
          title="Bookings could not load"
          details="We could not check your plan. Please try again."
          cta={
            <Button type="button" onClick={retry} className="mt-6 w-fit px-6">
              Retry
            </Button>
          }
        />
      </div>
    )
  }

  if (isLoading || !hasAccess) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F5F6F8]">
        <LoaderCircle innerBg="#f5f6f8" />
      </div>
    )
  }
  return children
}
