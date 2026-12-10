'use client'

import { useParams } from 'next/navigation'
import { Button, EmptyState, LoaderCircle } from '@/components/ui'
import { RiderLinkView } from '@/components/orders/rider/rider-link-view'
import { useRiderLink } from '@/services/orders'

const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status

/** The rider's handover page. Opens from the link, with no sign-in. */
export default function RiderLinkPage() {
  const { token } = useParams<{ token: string }>()
  const { data: view, isPending, error, refetch } = useRiderLink(token)

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }
  if (!view) {
    const unknown = statusOf(error) === 404
    return (
      <div className="mx-auto min-h-dvh max-w-125 bg-white pt-24 font-satoshi">
        <EmptyState
          emoji="🔗"
          title={unknown ? 'This link isn’t valid' : 'Couldn’t open this delivery'}
          details={
            unknown
              ? 'Check you opened the whole link the shop sent you, or call the shop.'
              : 'No connection. Move to where you have signal, then try again.'
          }
          cta={unknown ? undefined : <Button onClick={() => void refetch()}>Try again</Button>}
        />
      </div>
    )
  }
  return <RiderLinkView view={view} token={token} />
}
