'use client'

import { useState, useMemo, useRef } from 'react'
import { useParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { ArrowLeft, Check, Copy, Download } from 'lucide-react'
import Link from 'next/link'
import { useUserQRKit, useQRCodeSVG, useUpdateQRKit } from '@/services/qr'
import {
  Button,
  LoaderCircle,
  Switch,
  showNotificationToast,
} from '@/components/ui'
import { Pencil } from 'lucide-react'
import { applyBrandingToSVG } from '@/lib/utils/svg-branding'
import { useUserProfile } from '@/services/users'
import { QRKitPrintCard } from '@/components/qr/qr-kit-print-card'
import { downloadElementAsPDF } from '@/lib/utils/pdf-download'
import { usePlanCatalog } from '@/services/merchant-plans'

const GRADIENT_START = '#FB5012'
const GRADIENT_END = '#D72483'

export default function QRKitDetailPage() {
  const params = useParams()
  const id = params.id as string

  const router = useRouter()
  const { data: qrKit, isLoading, error } = useUserQRKit(id)
  const { data: svgContent } = useQRCodeSVG(qrKit?.qrCodeSvgUrl)
  const { data: profile } = useUserProfile()
  const { data: planCatalog } = usePlanCatalog()

  const [isDownloading, setIsDownloading] = useState(false)
  const [isEditingName, setIsEditingName] = useState(false)
  const [kitName, setKitName] = useState('')
  const cardRef = useRef<HTMLDivElement>(null)
  const updateQRKit = useUpdateQRKit()

  const handleUpdateName = async () => {
    if (!kitName.trim() || kitName === qrKit?.name) {
      setIsEditingName(false)
      return
    }

    try {
      await updateQRKit.mutateAsync({
        id,
        data: { name: kitName.trim() },
      })
      showNotificationToast({
        message: 'Name updated successfully',
        mode: 'success',
        duration: 2000,
      })
      setIsEditingName(false)
    } catch (error) {
      console.error('Failed to update name:', error)
      showNotificationToast({
        message: 'Failed to update name',
        mode: 'error',
        duration: 2000,
      })
    }
  }

  const brandedSvg = useMemo(() => {
    if (!svgContent) return null
    return applyBrandingToSVG(svgContent, GRADIENT_START, GRADIENT_END, null, 0)
  }, [svgContent])

  // Auth + merchant capability are enforced by the (merchant) layout.

  if (isLoading) {
    return (
      <div className="min-h-dvh bg-white flex items-center justify-center">
        <LoaderCircle innerBg="#FFFFFF" />
      </div>
    )
  }

  if (error || !qrKit) {
    return (
      <div className="min-h-dvh bg-white flex flex-col font-satoshi">
        <header className="flex items-center py-4 px-4">
          <Link
            href="/qr-kits"
            aria-label="Back to QR kits"
            className="-m-2.5 flex min-h-11 min-w-11 items-center justify-center"
          >
            <ArrowLeft className="w-6 h-6 text-black" />
          </Link>
        </header>
        <div className="flex-1 flex items-center justify-center">
          <p className="text-[#00000080] font-medium text-sm">
            QR kit not found
          </p>
        </div>
      </div>
    )
  }

  const isActive = qrKit.activationStatus === 'activated'
  const effectiveTier = planCatalog?.current.effectiveTier
  const canCollectFeedback =
    effectiveTier === 'PRO' || effectiveTier === 'PROMAX'

  const handleFeedbackToggle = (collectFeedback: boolean) => {
    updateQRKit.mutate(
      { id, data: { collectFeedback } },
      {
        onError: () =>
          showNotificationToast({
            message: 'Could not update feedback collection',
            mode: 'error',
          }),
      },
    )
  }

  const handleDownloadPDF = async () => {
    if (!cardRef.current || isDownloading) return

    setIsDownloading(true)
    try {
      await downloadElementAsPDF(cardRef.current, {
        filename: `firespot-qr-kit-${qrKit.serialNumber}.pdf`,
        scale: 4,
        backgroundColor: '#F4F6F8',
      })
      showNotificationToast({
        message: 'PDF downloaded successfully',
        mode: 'success',
        duration: 2000,
      })
    } catch (error) {
      console.error('Failed to download PDF:', error)
      showNotificationToast({
        message: 'Failed to download PDF',
        mode: 'error',
        duration: 2000,
      })
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[#f4f6f8]">
      <div className="max-w-125 mx-auto min-h-dvh flex flex-col font-satoshi">
        <header className="flex flex-col items-center py-1.5 px-4 sticky top-0 z-10 bg-[#F4F6F8]">
          <div className="w-full flex items-center">
            <Link
              href="/qr-kits"
              aria-label="Back to QR kits"
              className="-m-2.5 flex min-h-11 min-w-11 items-center justify-center"
            >
              <ArrowLeft className="w-6 h-6 text-black" />
            </Link>
            <div className="flex-1 text-center">
              <h1 className="text-base font-bold text-black">
                {qrKit.name || qrKit.serialNumber}
              </h1>
              <p className="text-xs text-[#00000066] font-medium">
                Collecting payments
              </p>
            </div>
            <div className="w-6" />
          </div>
        </header>

        <div className="flex-1 pb-8">
          <div className="flex justify-center mt-4 px-4">
            <QRKitPrintCard
              ref={cardRef}
              qrKit={qrKit}
              brandedSvg={brandedSvg}
              business={profile}
            />
          </div>
        </div>

        <div className="bg-white py-5 px-4">
          <div className="w-full">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-[#F1F1F1] pb-5">
                <span className="text-sm font-medium text-[#00000080]">
                  Name
                </span>
                <div className="flex-1 ml-4 flex justify-end min-w-0">
                  {isEditingName ? (
                    <div className="flex items-center gap-2 w-full max-w-[220px] min-w-0">
                      <input
                        type="text"
                        value={kitName}
                        onChange={(e) => setKitName(e.target.value)}
                        className="flex-1 min-w-0 text-sm font-bold text-black bg-[#F4F6F8] rounded-lg px-2 py-1 outline-none border border-[#0075FF]"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleUpdateName()
                          if (e.key === 'Escape') {
                            setKitName(qrKit.name || '')
                            setIsEditingName(false)
                          }
                        }}
                      />
                      <Button
                        type="button"
                        onClick={handleUpdateName}
                        disabled={updateQRKit.isPending}
                        className="shrink-0 w-fit h-8 text-xs font-bold px-3"
                      >
                        {updateQRKit.isPending ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-sm font-bold text-black truncate">
                        {qrKit.name || 'Name this QRkit'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setKitName(qrKit.name || '')
                          setIsEditingName(true)
                        }}
                        className="p-1"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#00000066]" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between border-b border-[#F1F1F1] pb-5">
                <span className="text-sm font-medium text-[#00000080]">
                  Status
                </span>
                <div className="flex items-center gap-1.5">
                  {isActive ? (
                    <>
                      <Check className="w-4 h-4 text-[#34C759]" />
                      <span className="text-sm font-bold text-[#34C759]">
                        Active
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-bold text-[#FF3B30]">
                      Inactive
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-b border-[#F1F1F1] pb-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-[#00000080]">
                      Collect feedback
                    </span>
                    {!canCollectFeedback && (
                      <span className="rounded-[4px] bg-[#9CA3AF] px-1 py-0.5 text-[10px] font-bold leading-none text-white">
                        PRO
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#9CA3AF]">
                    Ask after a completed payment
                  </p>
                </div>
                <Switch
                  checked={qrKit.collectFeedback === true}
                  onCheckedChange={handleFeedbackToggle}
                  disabled={updateQRKit.isPending}
                />
              </div>

              <div className="flex items-center justify-between border-b border-[#F1F1F1] pb-5">
                <span className="text-sm font-medium text-[#00000080]">
                  Serial Number
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-black">
                    {qrKit.serialNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(qrKit.serialNumber)
                      showNotificationToast({
                        message: 'QR kit number copied',
                        mode: 'success',
                        duration: 2000,
                      })
                    }}
                    className="p-1"
                  >
                    <Copy className="w-4 h-4 text-[#00000066]" />
                  </button>
                </div>
              </div>
            </div>

            <div className="my-5 bg-[#F0F7FF] rounded-[12px] px-4 py-3 flex items-center gap-3">
              <div className="w-5 h-5 rounded-full bg-[#0075FF] flex items-center justify-center shrink-0 mt-0.5">
                <span className="text-white text-xs font-bold">i</span>
              </div>
              <p className="text-sm text-[#00000080] font-medium">
                Download and print your QR kit to start receiving payments and
                connecting with your customers.
              </p>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#F1F1F1] pt-5">
              <Button
                type="button"
                onClick={() =>
                  router.push(`/order-qr-kit?qrKitId=${qrKit._id}`)
                }
                className="bg-black text-white hover:bg-black/90"
              >
                Order a physical unit of this QR kit
              </Button>

              <Button
                variant="secondary"
                onClick={handleDownloadPDF}
                disabled={isDownloading}
                className="flex items-center justify-center gap-2 bg-[#F1F1F1] text-black hover:bg-[#E8E8E8]"
              >
                <Download className="w-5 h-5" />
                <span>
                  {isDownloading ? 'Generating...' : 'Download PDF version'}
                </span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
