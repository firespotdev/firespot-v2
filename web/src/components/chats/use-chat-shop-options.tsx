'use client'

import { useMemo, useRef } from 'react'
import { useRouter } from '@bprogress/next/app'
import { showNotificationToast } from '@/components/ui'
import {
  GRADIENT_END,
  GRADIENT_START,
  QRKitPrintCard,
} from '@/components/qr/qr-kit-print-card'
import { applyBrandingToSVG } from '@/lib/utils/svg-branding'
import { downloadElementAsPDF } from '@/lib/utils/pdf-download'
import { useArchiveChat } from '@/services/chats'
import { useDrawerStore } from '@/services/drawer'
import { useQRCodeSVG, useUserQRKits } from '@/services/qr'
import { useUserProfile } from '@/services/users'

const toast = (message: string, mode: 'success' | 'error' = 'success') =>
  showNotificationToast({ message, mode, duration: 2000 })

/**
 * The shop's ⋯ menu in a chat. Returns the opener plus the hidden QR card
 * the PDF is drawn from, which has to be on the page.
 */
export function useChatShopOptions(chatId: string, enabled: boolean) {
  const router = useRouter()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const archive = useArchiveChat()
  const cardRef = useRef<HTMLDivElement>(null)
  const { data: kits } = useUserQRKits({ enabled })
  const kit = kits?.data?.[0]
  const { data: svgContent } = useQRCodeSVG(enabled ? kit?.qrCodeSvgUrl : null)
  const { data: profile } = useUserProfile()
  const brandedSvg = useMemo(
    () =>
      svgContent
        ? applyBrandingToSVG(svgContent, GRADIENT_START, GRADIENT_END, null, 0)
        : null,
    [svgContent],
  )

  const needKit = () => {
    if (kit) return true
    toast("You don't have a QR kit yet", 'error')
    return false
  }

  const orderUnit = () => {
    if (needKit()) router.push(`/order-qr-kit?qrKitId=${kit!._id}`)
  }

  const downloadPdf = async () => {
    if (!needKit()) return
    if (!cardRef.current || !brandedSvg) {
      toast('Your QR kit is still loading. Try again.', 'error')
      return
    }
    try {
      await downloadElementAsPDF(cardRef.current, {
        filename: `firespot-qr-kit-${kit!.serialNumber}.pdf`,
        scale: 4,
        backgroundColor: '#F4F6F8',
      })
      toast('PDF downloaded successfully')
    } catch {
      toast('Failed to download PDF', 'error')
    }
  }

  const shareKit = async () => {
    if (!needKit()) return
    const url = `${process.env.NEXT_PUBLIC_APP_URL}/pay/${kit!.serialNumber}`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Share QR kit', url })
        return
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
      }
    }
    // No share sheet (e.g. desktop browsers): copy the link instead.
    try {
      await navigator.clipboard.writeText(url)
      toast('Link copied')
    } catch {
      toast('Could not share your QR kit. Try again.', 'error')
    }
  }

  const archiveRecord = () =>
    archive.mutate(chatId, {
      onSuccess: () => {
        toast('Customer record archived')
        router.push('/messages')
      },
      onError: () => toast('Could not archive this chat. Try again.', 'error'),
    })

  const open = () =>
    openDrawer({
      type: 'chat-options',
      props: {
        onOrderUnit: orderUnit,
        onDownloadPdf: () => void downloadPdf(),
        onShareKit: () => void shareKit(),
        onArchive: archiveRecord,
      },
    })

  const printCard =
    enabled && kit ? (
      <div aria-hidden className="pointer-events-none fixed top-0 -left-[9999px]">
        <QRKitPrintCard ref={cardRef} qrKit={kit} brandedSvg={brandedSvg} business={profile} />
      </div>
    ) : null

  return { open, printCard }
}
