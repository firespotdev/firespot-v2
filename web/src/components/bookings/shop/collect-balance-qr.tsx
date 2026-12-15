'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from '@bprogress/next/app'
import { CaretRightIcon, LinkSimpleIcon, PencilSimpleLineIcon, ShareIcon, XIcon } from '@phosphor-icons/react'
import {
  Button,
  GradientQRCode,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { useOpenOrderItems } from '@/components/orders/shop/order-sections'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useUserProfile } from '@/services/users'
import { useShopBooking, useShopBookingDay, type ShopBooking } from '@/services/bookings'
import { money, serviceCount } from '../booking-format'

const TILE =
  'flex h-19 flex-1 flex-col items-center justify-center gap-2 rounded-[12px] bg-[#F4F6F8] py-2 text-[14px] font-medium text-black hover:bg-[#F4F6F8]/80'

/** Back to the booking once the customer has paid what was asked. */
function usePaidWatch(booking: ShopBooking | undefined, id: string) {
  const router = useRouter()
  const paidCount = useRef<number | null>(null)
  useEffect(() => {
    if (!booking) return
    const count = booking.balancePayments.length
    if (paidCount.current === null) {
      paidCount.current = count
      return
    }
    if (count > paidCount.current) {
      paidCount.current = count
      showNotificationToast({ message: 'Balance paid', mode: 'success' })
      router.replace(`/bookings/${id}`)
    }
  }, [booking, id, router])
}

/** "Collect": the QR the customer scans to pay the balance, or cash. */
export function CollectBalanceQr({ id }: { id: string }) {
  const close = useSafeBack(`/bookings/${id}`)
  const { data: booking } = useShopBooking(id, 5_000)
  const { data: profile } = useUserProfile()
  const { recordCash } = useShopBookingDay()
  const openItems = useOpenOrderItems()
  usePaidWatch(booking, id)

  const request = booking?.balanceRequest
  if (!booking || !request) {
    return (
      <div className="flex h-dvh items-center justify-center bg-white">
        <LoaderCircle />
      </div>
    )
  }

  const url = request.payUrl
  const showServices = () =>
    openItems(
      booking.services.map((service) => ({
        productId: service.id,
        name: service.name,
        imageUrl: service.imageUrl,
        unitPrice: service.price,
        quantity: 1,
        lineTotal: service.price,
      })),
    )
  const copy = () => {
    void navigator.clipboard.writeText(url)
    showNotificationToast({ message: 'Payment link copied', mode: 'success' })
  }
  const share = () => {
    if (navigator.share) void navigator.share({ title: 'Firespot Pay', url })
    else copy()
  }
  const cash = () =>
    // The payment watcher above says "Balance paid" and goes back.
    recordCash.mutate(booking.id, {
      onError: (error) =>
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t record the cash'),
          mode: 'error',
        }),
    })

  return (
    <div className="mx-auto flex h-dvh max-w-125 flex-col bg-white font-satoshi">
      <header className="relative flex h-14 shrink-0 items-center justify-center border-b border-[#F1F1F1] px-4">
        <h1 className="text-base font-bold text-black">Collect</h1>
        <Button
          type="button"
          variant="ghost"
          aria-label="Close"
          onClick={close}
          className="absolute right-2 size-10 p-0 hover:bg-transparent"
        >
          <XIcon className="size-5" />
        </Button>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
        <p className="mb-5 text-[15px] leading-[140%] font-medium text-black/50">
          Ask customer to scan <br /> the QR code below to pay
        </p>
        <p className="font-family-sofia-pro text-[48px] font-medium text-black">
          {money(request.amount)}
        </p>
        <Button
          type="button"
          variant="ghost"
          onClick={showServices}
          className="mt-2 mb-2 h-auto gap-1 p-0 text-sm font-medium text-black/50 hover:bg-transparent hover:text-black/50"
        >
          For
          <span className="text-black underline underline-offset-3">
            {serviceCount(booking.services.length)} · balance
          </span>
          <CaretRightIcon weight="bold" className="size-3.5 text-black" />
        </Button>
        <div className="rounded-[20px] bg-linear-to-tr from-[#D72483] to-[#FB5012] p-0.75">
          <div className="flex items-center justify-center rounded-[18px] bg-white p-3.5">
            <GradientQRCode
              value={url}
              size={210}
              className="overflow-hidden rounded-[10px]"
              centerImageUrl={profile?.businessImageUrl || profile?.profilePhotoUrl}
              centerImageAlt={profile?.businessName || 'Merchant'}
              centerImageSize={74}
              showFirespotBadge
            />
          </div>
        </div>
      </main>
      <footer className="flex shrink-0 gap-3 border-t border-[#F4F6F8] px-4 py-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        <Button type="button" onClick={copy} className={TILE}>
          <LinkSimpleIcon className="size-5" />
          Copy link
        </Button>
        <Button type="button" onClick={share} className={TILE}>
          <ShareIcon className="size-5" />
          Share link
        </Button>
        <Button type="button" onClick={cash} disabled={recordCash.isPending} className={TILE}>
          <PencilSimpleLineIcon className="size-5" />
          Record cash
        </Button>
      </footer>
    </div>
  )
}
