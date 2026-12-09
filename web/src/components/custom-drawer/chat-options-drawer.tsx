'use client'

import { Archive, Download, Truck, Upload } from 'lucide-react'
import { ActionList, ActionListItem, CircularIconButton } from '../ui'

interface ChatOptionsDrawerProps {
  closeDrawer: () => void
  onOrderUnit: () => void
  onDownloadPdf: () => void
  onShareKit: () => void
  onArchive: () => void
}

const ICON = { size: 24, strokeWidth: 1.75, className: 'text-black' } as const

/** The ⋯ menu a shop sees in a chat with a customer. */
export function ChatOptionsDrawer({
  closeDrawer,
  onOrderUnit,
  onDownloadPdf,
  onShareKit,
  onArchive,
}: ChatOptionsDrawerProps) {
  const run = (action: () => void) => () => {
    closeDrawer()
    action()
  }

  return (
    <div className="flex h-full flex-col font-satoshi">
      <header className="relative mb-2 flex h-13 w-full items-center justify-between px-4">
        <div className="w-full text-center">
          <h2 className="text-[17px] leading-none font-bold text-black">
            Select an option
          </h2>
        </div>
        <CircularIconButton icon="x" onClick={closeDrawer} />
      </header>

      <div className="flex flex-col gap-4 px-3 pb-6">
        <ActionList>
          <ActionListItem
            icon={<Truck {...ICON} />}
            title="Order a physical unit online"
            onClick={run(onOrderUnit)}
          />
          <ActionListItem
            icon={<Download {...ICON} />}
            title="Download PDF version"
            onClick={run(onDownloadPdf)}
          />
          <ActionListItem
            icon={<Upload {...ICON} />}
            title="Share QR kit"
            onClick={run(onShareKit)}
          />
        </ActionList>
        <ActionList>
          <ActionListItem
            icon={<Archive size={24} strokeWidth={1.75} />}
            title="Archive customer record"
            danger
            onClick={run(onArchive)}
          />
        </ActionList>
      </div>
    </div>
  )
}
