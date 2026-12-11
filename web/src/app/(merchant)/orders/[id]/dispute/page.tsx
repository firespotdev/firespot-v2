'use client'

import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { format } from 'date-fns'
import { Check } from 'lucide-react'
import { AppCard, Button, CircularIconButton, LoaderCircle } from '@/components/ui'
import { OrderLoadError } from '@/components/orders/order-load-error'
import { useShopOrder } from '@/services/orders'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <span className="shrink-0 text-[14px] font-medium text-[#00000080]">{label}</span>
      <span className="text-right text-[14px] font-medium text-black">{children}</span>
    </div>
  )
}

/** The seller's view of Firespot's decision on an order dispute. */
export default function ShopDisputeDecidedPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: order, isPending, refetch } = useShopOrder(id)
  const toOrder = () => router.replace(`/orders/${id}`)

  if (isPending) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  const dispute = order?.dispute
  if (!order || dispute?.status !== 'resolved') {
    return (
      <div className="mx-auto min-h-dvh max-w-125 bg-[#F4F6F8]">
        <OrderLoadError
          emoji="🗂️"
          title="No decision yet"
          details="Firespot hasn’t decided a dispute on this order."
          onRetry={() => void refetch()}
        />
      </div>
    )
  }

  const who = order.customer.name?.trim().split(/\s+/)[0] || 'the customer'
  const forCustomer = dispute.decision === 'customer'
  const fallback = forCustomer
    ? `Firespot reviewed both sides and ruled for ${who}. Refund them for the problem they reported.`
    : `Firespot reviewed both sides and ruled in your favour.`

  return (
    <div className="mx-auto flex h-dvh max-w-125 flex-col overflow-hidden bg-linear-to-b from-white to-[#F4F6F8] font-satoshi">
      <div className="flex shrink-0 justify-end px-4 py-3">
        <CircularIconButton size="lg" onClick={toOrder} />
      </div>

      <div className="flex flex-1 flex-col items-center overflow-y-auto px-7 pt-8">
        <div className="flex size-17 shrink-0 items-center justify-center rounded-full border-[3px] border-[#24C166]">
          <Check className="size-8 text-[#24C166]" strokeWidth={3} />
        </div>
        <h1 className="mt-7 mb-2.5 text-center text-[20px] leading-none font-bold text-black">
          Dispute resolved
        </h1>
        <p className="mb-6 text-center text-[14px] leading-[140%] font-medium text-[#00000080]">
          {dispute.resolutionNote || fallback}
        </p>

        <AppCard variant="bordered" padding="md" className="w-full shadow-[0px_2px_8px_0px_#0000000A]">
          <p className="pb-1 text-[11px] font-bold tracking-[1.5px] text-[#9CA3AF]">
            RESOLUTION DETAILS
          </p>
          <Row label="Decision">{forCustomer ? 'Ruled for the customer' : 'Ruled in your favour'}</Row>
          <Row label="Issue">{dispute.reason}</Row>
          <Row label="Order">{order.number}</Row>
          {dispute.resolvedAt && (
            <Row label="Date and time">
              {format(new Date(dispute.resolvedAt), "MMM d, yyyy '·' h:mm a")}
            </Row>
          )}
        </AppCard>
      </div>

      <div className="mx-auto w-full shrink-0 space-y-2 px-7 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button onClick={toOrder} className="h-12">
          View order
        </Button>
        <Button
          variant="ghost"
          onClick={() => router.replace('/orders?tab=completed')}
          className="h-12 w-full bg-transparent text-[16px] font-bold text-black"
        >
          Back to orders
        </Button>
      </div>
    </div>
  )
}
