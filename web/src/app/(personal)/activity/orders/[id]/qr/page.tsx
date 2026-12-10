'use client'

import { useParams } from 'next/navigation'
import { CaretRightIcon, ExportIcon, LinkSimpleIcon, XIcon } from '@phosphor-icons/react'
import { Button, GradientQRCode, LoaderCircle, showNotificationToast } from '@/components/ui'
import { itemsLabel, ngn } from '@/components/orders/shop/order-format'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useMyOrder } from '@/services/orders'

const TILE =
  'flex h-19 flex-1 flex-col items-center gap-2 rounded-xl bg-[#F4F6F8] px-2.5 py-4 text-[14px] leading-5 font-medium text-black hover:bg-[#ECEEF0]'

/** The QR the shop scans to hand the order over, with the PIN as a fallback. */
export default function OrderQrPage() {
  const { id } = useParams<{ id: string }>()
  const close = useSafeBack(`/activity/orders/${id}`)
  const { data: order, isPending } = useMyOrder(id)
  const code = order?.handoverCode

  const copyPin = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code.pin)
      showNotificationToast({ message: 'PIN copied' })
    } catch {
      showNotificationToast({ message: 'Couldn’t copy the PIN' })
    }
  }

  // For someone collecting on the customer's behalf.
  const share = async () => {
    if (!order || !code) return
    const text = `Order ${order.number} from ${order.shop.name ?? 'Firespot'}. PIN: ${code.pin}`
    if (navigator.share) {
      await navigator.share({ title: `Order ${order.number}`, text, url: code.qrUrl }).catch(() => undefined)
      return
    }
    await copyPin()
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white font-satoshi">
      <header className="relative flex h-13 items-center justify-center border-b border-[#F1F1F1] px-4">
        <h1 className="text-[16px] leading-6 font-bold">Order QR</h1>
        <Button type="button" variant="ghost" aria-label="Close" onClick={close} className="absolute right-2 size-9 p-0">
          <XIcon className="size-6" />
        </Button>
      </header>

      {isPending ? (
        <div className="flex flex-1 items-center justify-center"><LoaderCircle /></div>
      ) : !order || !code ? (
        <p className="px-8 pt-16 text-center text-[15px] leading-5 text-black/60">
          {!order
            ? 'Couldn’t open this order.'
            : order.status === 'completed' || order.status === 'cancelled'
              ? 'This order is closed, so it no longer needs a QR.'
              : `Your QR shows here when your order is ${order.fulfilment.mode === 'pickup' ? 'ready for pickup' : 'on the way'}.`}
        </p>
      ) : (
        <>
          <div className="flex flex-1 flex-col items-center px-6 pt-8 text-center">
            <p className="max-w-40 text-[15px] leading-5 font-medium text-black/50">
              Show this QR when you {order.fulfilment.mode === 'pickup' ? 'collect' : 'receive'} your order
            </p>
            <p className="pt-4 font-sofia-pro text-[48px] leading-12 font-medium tracking-[-3px] text-black">
              {code.pin}
            </p>
            <p className="flex items-center gap-1 pt-4 text-[14px] leading-5 font-medium text-black/50">
              PIN <span className="text-black underline underline-offset-2">if the scan fails</span>
              <CaretRightIcon weight="bold" className="size-4 text-black" aria-hidden />
            </p>
            <div className="mt-4 rounded-[20.5px] bg-linear-to-b from-[#FB5012] to-[#D72483] p-[3.4px] shadow-[0_3.4px_6.9px_0_#0000000A]">
              <div className="rounded-[17px] bg-white p-2.5">
                <GradientQRCode
                  value={code.qrUrl}
                  size={212}
                  centerImageUrl={order.shop.imageUrl}
                  centerImageAlt={order.shop.name ?? 'Shop'}
                  centerImageSize={82}
                  showFirespotBadge
                />
              </div>
            </div>
            <p className="pt-6 text-[13px] leading-4.5 font-medium text-black/40">
              Order {order.number} • {itemsLabel(order.itemCount)} • {ngn(order.total)}
            </p>
          </div>
          <div className="mt-6 flex gap-3 border-t border-[#F1F1F1] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),16px)]">
            <Button type="button" variant="ghost" onClick={() => void copyPin()} className={TILE}>
              <LinkSimpleIcon className="size-5" /> Copy PIN
            </Button>
            <Button type="button" variant="ghost" onClick={() => void share()} className={TILE}>
              <ExportIcon className="size-5" /> Share
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
