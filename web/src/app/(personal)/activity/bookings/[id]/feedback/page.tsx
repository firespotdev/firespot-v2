'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { CheckCircleIcon, XIcon } from '@phosphor-icons/react'
import { format } from 'date-fns'
import { Button, LoaderCircle, showNotificationToast } from '@/components/ui'
import { MerchantAvatar } from '@/components/layout'
import { FeedbackForm } from '@/components/feedback/feedback-form'
import { useBookingReceipt } from '@/components/bookings/customer/use-booking-receipt'
import { apiErrorBody } from '@/components/orders/shop/order-errors'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useBooking } from '@/services/bookings'
import { useOrderFeedbackEligibility, useSubmitFeedback } from '@/services/feedback'

/** Rate the shop the day after a booking is done; the receipt follows. */
export default function BookingFeedbackPage() {
  const { id } = useParams<{ id: string }>()
  const close = useSafeBack(`/activity/bookings/${id}`)
  const { data: booking, isPending } = useBooking(id)
  const saleId = booking?.feedbackSaleId ?? undefined
  const { data: eligibility, isPending: checking } = useOrderFeedbackEligibility(saleId)
  const submit = useSubmitFeedback()
  const openReceipt = useBookingReceipt()
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const shop = booking?.merchant.name ?? 'the shop'

  const send = () => {
    if (!saleId || !rating || !comment.trim()) return
    submit.mutate(
      { saleId, rating, comment: comment.trim() },
      {
        onSuccess: () => {
          setSent(true)
          if (booking) openReceipt(booking)
        },
        onError: (error) =>
          showNotificationToast({
            message:
              (apiErrorBody(error)?.message as string | undefined) ??
              'Couldn’t send your feedback. Try again.',
          }),
      },
    )
  }

  let body: React.ReactNode
  if (isPending || (saleId && checking)) {
    body = <div className="flex flex-1 items-center justify-center"><LoaderCircle /></div>
  } else if (sent) {
    body = (
      <div className="flex flex-1 flex-col items-center px-6 pt-16 text-center">
        <CheckCircleIcon weight="fill" className="size-16 text-[#24C166]" />
        <h1 className="pt-5 text-[22px] font-bold">Feedback sent</h1>
        <p className="pt-2 text-[15px] leading-5 text-black/50">Thank you for rating {shop}.</p>
        <Button type="button" onClick={close} className="mt-8 h-12 rounded-full">
          Done
        </Button>
      </div>
    )
  } else if (!eligibility?.eligible) {
    body = (
      <p className="px-8 pt-16 text-center text-[15px] leading-5 text-black/60">
        {eligibility?.reason === 'submitted'
          ? 'You’ve already rated this booking. Thank you!'
          : 'Feedback isn’t open for this booking.'}
      </p>
    )
  } else {
    body = (
      <div className="flex flex-col px-4 pt-6">
        <div className="text-center">
          <h1 className="text-[20px] font-bold -tracking-[0.4px]">Rate your experience</h1>
          <p className="mt-1 text-sm font-medium text-black/50">
            at {shop}
            {booking?.merchant.area ? `, ${booking.merchant.area}` : ''}
          </p>
        </div>
        <FeedbackForm
          rating={rating}
          comment={comment}
          pending={submit.isPending}
          onRating={setRating}
          onComment={setComment}
          onSubmit={send}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white font-satoshi">
      <header className="flex items-center gap-3 border-b border-[#F3F4F6] px-3 py-2.5">
        <MerchantAvatar profilePhotoUrl={booking?.merchant.imageUrl} alt={shop} size={28} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-bold">Feedback for {shop}</p>
          {booking?.doneAt && (
            <p className="text-[11px] font-medium text-[#64748B]">
              {format(new Date(booking.doneAt), 'd MMMM, yyyy')}
            </p>
          )}
        </div>
        <Button type="button" variant="ghost" aria-label="Close" onClick={close} className="size-8 p-0">
          <XIcon className="size-5" />
        </Button>
      </header>
      {body}
    </div>
  )
}
