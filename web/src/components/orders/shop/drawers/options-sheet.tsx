'use client'

import { CaretRightIcon, XIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'

export interface SheetOption {
  icon: React.ReactNode
  label: string
  onSelect: () => void
}

interface OptionsSheetProps {
  /** Each group is its own white card. Empty groups are left out. */
  groups: SheetOption[][]
  closeDrawer: () => void
}

/** "Select an option": grouped rows on a grey sheet, as on Figma. */
export function OptionsSheet({ groups, closeDrawer }: OptionsSheetProps) {
  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <header className="relative flex h-13 items-center justify-center border-b border-[#EBEBEB] px-4">
        <h2 className="text-[16px] leading-6 font-bold text-black">Select an option</h2>
        <Button
          type="button"
          variant="ghost"
          aria-label="Close"
          onClick={closeDrawer}
          className="absolute top-1/2 right-2 size-10 -translate-y-1/2 p-0 hover:bg-transparent"
        >
          <XIcon className="size-6" />
        </Button>
      </header>
      <div className="flex flex-col gap-3 px-3 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        {groups
          .filter((group) => group.length > 0)
          .map((group) => (
            <div
              key={group[0].label}
              className="overflow-hidden rounded-xl shadow-[0_4px_8px_0_#0000000A]"
            >
              {group.map((option) => (
                <Button
                  key={option.label}
                  type="button"
                  variant="ghost"
                  onClick={option.onSelect}
                  className="flex h-13 w-full items-center gap-3 rounded-none border-b border-[#F4F6F8] bg-white px-4 text-left text-[16px] leading-6 font-medium text-black last:border-b-0 hover:bg-[#F9FAFB]"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center [&_svg]:size-6">
                    {option.icon}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <CaretRightIcon className="size-4 text-black/30" aria-hidden />
                </Button>
              ))}
            </div>
          ))}
      </div>
    </div>
  )
}
