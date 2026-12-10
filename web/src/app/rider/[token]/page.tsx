'use client'

import { useParams } from 'next/navigation'
import { BackButton, LoaderCircle } from '@/components/ui'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { useSafeBack } from '@/hooks/use-safe-back'
import { RiderLinkView } from '@/components/orders/rider/rider-link-view'
import { useRiderLink } from '@/services/orders'

const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status

/** The rider's handover page. Opens from the link, with no sign-in. */
export default function RiderLinkPage() {
  const { token } = useParams<{ token: string }>()
  const { data: view, isPending, error, refetch } = useRiderLink(token)
  // Riders usually arrive from WhatsApp or SMS, with no page here to go back to.
  const back = useSafeBack('/')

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
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white font-satoshi">
        <header className="flex h-13 items-center p-2">
          <BackButton onClick={back} />
        </header>
        <OrderLoadError
          emoji="🔗"
          title={unknown ? 'This link isn’t valid' : 'Couldn’t open this delivery'}
          details={
            unknown
              ? 'Check you opened the whole link the shop sent you, or call the shop.'
              : 'No connection. Move to where you have signal, then try again.'
          }
          onRetry={unknown ? undefined : () => void refetch()}
        />
      </div>
    )
  }
  return <RiderLinkView view={view} token={token} />
}
