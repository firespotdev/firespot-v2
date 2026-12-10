'use client'

import { ArrowLeft, MoreHorizontal } from 'lucide-react'
import { Button, showNotificationToast } from '@/components/ui'

const ICON_BUTTON = 'size-9 shrink-0 rounded-xl p-1.5 text-black hover:bg-black/5'

/** Back and More on a white bar, as on Figma's Order details screens. */
export function OrderDetailTopBar({
  onBack,
  onMore,
  showMore = true,
}: {
  onBack: () => void
  onMore?: () => void
  /** Off when there's no order to act on, as on the error screen. */
  showMore?: boolean
}) {
  return (
    <header className="sticky top-0 z-20 flex h-13 items-center justify-between bg-white p-2">
      <Button type="button" variant="ghost" aria-label="Back" onClick={onBack} className={ICON_BUTTON}>
        <ArrowLeft className="size-6" />
      </Button>
      {showMore && (
        <Button
          type="button"
          variant="ghost"
          aria-label="More"
          onClick={onMore ?? (() => showNotificationToast({ message: 'Coming soon' }))}
          className={ICON_BUTTON}
        >
          <MoreHorizontal className="size-6" />
        </Button>
      )}
    </header>
  )
}
