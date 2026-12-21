'use client'

import { Button, Spinner, showNotificationToast } from '@/components/ui'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'
import { PILL_CLASS } from '../order-card-parts'
import { orderErrorMessage } from '../order-errors'

/** Texts the rider their handover link again. */
export function ResendRiderLink({ order }: { order: ShopOrder }) {
  const resend = useShopOrderAction(ShopOrdersApi.resendRiderLink)
  const send = () =>
    resend.mutate(order.id, {
      onSuccess: (updated) =>
        showNotificationToast(
          updated.riderLink?.sms === 'failed'
            ? {
                message: 'The link wasn’t delivered. Share it with your rider instead.',
                mode: 'error',
              }
            : { message: 'Sending the handover link again' },
        ),
      onError: (error) =>
        showNotificationToast({ message: orderErrorMessage(error), mode: 'error' }),
    })
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={resend.isPending}
      onClick={send}
      className={`${PILL_CLASS} h-auto w-auto hover:bg-[#E9EBED] hover:text-black`}
    >
      {resend.isPending ? <Spinner /> : 'RESEND'}
    </Button>
  )
}
