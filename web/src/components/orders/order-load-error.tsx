import { Button, EmptyState } from '@/components/ui'

interface OrderLoadErrorProps {
  emoji: string
  title: string
  details: string
  onRetry?: () => void
}

/** "Couldn't open this order": centred in the space under the top bar. */
export function OrderLoadError({ emoji, title, details, onRetry }: OrderLoadErrorProps) {
  return (
    <div className="flex flex-1 items-center justify-center px-6 pb-24">
      <EmptyState
        emoji={<span className="text-[56px] leading-none">{emoji}</span>}
        title={title}
        details={details}
        cta={
          onRetry && (
            <Button type="button" onClick={onRetry} className="mt-6 w-auto px-8">
              Try again
            </Button>
          )
        }
      />
    </div>
  )
}
