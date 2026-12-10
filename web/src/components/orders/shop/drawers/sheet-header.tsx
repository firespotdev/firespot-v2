import { ArrowLeftIcon, XIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui'

interface SheetHeaderProps {
  title: string
  subtitle?: string
  onClose: () => void
  onBack?: () => void
}

/** Centered title with optional back and a close button. */
export function SheetHeader({ title, subtitle, onClose, onBack }: SheetHeaderProps) {
  return (
    <header className="relative flex min-h-17 flex-col items-center justify-center px-12 py-3.5 text-center">
      {onBack && (
        <Button
          type="button"
          variant="ghost"
          aria-label="Back"
          onClick={onBack}
          className="absolute top-3.5 left-2 size-10 p-0 hover:bg-transparent"
        >
          <ArrowLeftIcon className="size-6" />
        </Button>
      )}
      <h2 className="text-[16px] leading-5 font-bold text-black">{title}</h2>
      {subtitle && <p className="pt-0.5 text-[12px] leading-4 font-medium text-[#6B7280]">{subtitle}</p>}
      <Button
        type="button"
        variant="ghost"
        aria-label="Close"
        onClick={onClose}
        className="absolute top-3.5 right-2 size-10 p-0 hover:bg-transparent"
      >
        <XIcon className="size-6" />
      </Button>
    </header>
  )
}
