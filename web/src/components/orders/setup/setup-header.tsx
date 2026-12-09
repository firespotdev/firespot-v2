import { BackButton } from '@/components/ui'
import { cn } from '@/lib/utils'

/** A 52px screen header: back arrow on the left, title in the middle. */
export function SetupHeader({
  title,
  onBack,
  className,
}: {
  title: string
  onBack: () => void
  className?: string
}) {
  return (
    <header
      className={cn(
        'relative flex h-13 shrink-0 items-center justify-center px-4 shadow-[0px_1px_1px_0px_#00000014]',
        className,
      )}
    >
      <BackButton
        onClick={onBack}
        iconSize={24}
        className="absolute left-2 size-10 min-h-10 min-w-10"
      />
      <h1 className="text-[16px] leading-5 font-bold text-black">{title}</h1>
    </header>
  )
}
