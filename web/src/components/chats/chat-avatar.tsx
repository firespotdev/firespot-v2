import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'

/** A shop or customer picture inside the thin grey ring used across chats. */
export function ChatAvatar({
  imageUrl,
  name,
  size,
  className,
}: {
  imageUrl?: string
  name: string
  /** The picture's size; the ring adds 6px. */
  size: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full border-2 border-[#D9DEE6] bg-white p-px',
        className,
      )}
    >
      <MerchantAvatar profilePhotoUrl={imageUrl} alt={name} size={size} />
    </span>
  )
}
