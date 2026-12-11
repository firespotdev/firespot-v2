'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { useQueryClient } from '@tanstack/react-query'
import { Button, LoaderCircle } from '@/components/ui'
import { useSafeBack } from '@/hooks/use-safe-back'
import { ReportForm } from '@/components/personal/report/report-form'
import { ReportHeader } from '@/components/personal/report/report-header'
import { ReportSaleCard } from '@/components/personal/report/report-sale-card'
import { ReportSubmitted } from '@/components/personal/report/report-submitted'
import { type MyOrder, myOrderKey, myOrdersKey, useMyOrder } from '@/services/orders'
import { ORDER_DISPUTE_CATEGORIES, type ReportSale } from '@/services/reports'

const NOTICE =
  'Disputes are reviewed by Firespot. The shop will be asked for proof of delivery.'

const trackHref = (reportId: string) => `/dispute?reportId=${reportId}`

/** The order in the shape of the report screens' card. */
const asReportSale = (order: MyOrder): ReportSale => ({
  _id: order.id,
  amount: order.total,
  status: order.status,
  date: order.completedAt ?? order.placedAt,
  itemCount: order.itemCount,
  merchant: {
    _id: order.shop.id,
    businessName: order.shop.name,
    imageUrl: order.shop.imageUrl,
  },
})

function Message({ title, body, onBack }: { title: string; body: string; onBack: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F4F6F8] px-6 text-center font-satoshi">
      <h1 className="text-[20px] font-bold text-black">{title}</h1>
      <p className="mt-1 text-sm font-medium text-[#00000080]">{body}</p>
      <Button onClick={onBack} className="mt-6 w-auto px-8">
        Go back
      </Button>
    </div>
  )
}

/** Report issue on a completed order, within 48 hours of completion. */
export default function ReportOrderPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const queryClient = useQueryClient()
  const orderHref = `/activity/orders/${id}`
  const goBack = useSafeBack(orderHref)
  const { data: order, isLoading } = useMyOrder(id)
  const [submittedId, setSubmittedId] = useState<string>()

  const openDisputeId = order?.dispute?.open ? order.dispute.id : undefined

  // An order with an open dispute goes straight to its progress.
  useEffect(() => {
    if (openDisputeId && !submittedId) router.replace(trackHref(openDisputeId))
  }, [openDisputeId, submittedId, router])

  const submitted = (reportId: string) => {
    setSubmittedId(reportId)
    void queryClient.invalidateQueries({ queryKey: myOrderKey(id) })
    void queryClient.invalidateQueries({ queryKey: myOrdersKey })
  }

  if (isLoading || (openDisputeId && !submittedId)) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
        <LoaderCircle />
      </div>
    )
  }

  if (!order) {
    return (
      <Message
        title="Order not found"
        body="It may belong to another account."
        onBack={goBack}
      />
    )
  }

  const shopName = order.shop.name || 'the shop'

  if (submittedId) {
    return (
      <ReportSubmitted
        shopName={shopName}
        orderNumber={order.number}
        onTrack={() => router.replace(trackHref(submittedId))}
        onHome={() => router.replace('/home')}
      />
    )
  }

  if (!order.canReport) {
    return (
      <Message
        title="This order can't be reported"
        body="You can report a problem for 48 hours after an order is completed."
        onBack={goBack}
      />
    )
  }

  return (
    <div className="mx-auto min-h-dvh max-w-125 bg-linear-to-b from-[#FFFFFF] to-[#F4F6F8]">
      <ReportHeader title="Report issue" onBack={goBack} />

      <main className="px-3 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <ReportSaleCard
          sale={asReportSale(order)}
          statusLabel={order.fulfilment.mode === 'pickup' ? 'Collected' : 'Delivered'}
          onOpen={() => router.push(orderHref)}
        />
        <ReportForm
          target={{ orderId: id }}
          categories={ORDER_DISPUTE_CATEGORIES}
          notice={NOTICE}
          onSubmitted={submitted}
        />
      </main>
    </div>
  )
}
