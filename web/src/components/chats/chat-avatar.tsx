import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'

/** A picture inside the 2px grey ring used across chats; the ring adds 8px. */
export function ChatAvatar({
  imageUrl,
  name,
  size,
  className,
}: {
  imageUrl?: string
  name: string
  size: number
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full border-2 border-[#D1D5DB] p-0.5',
        className,
      )}
    >
      <MerchantAvatar profilePhotoUrl={imageUrl} alt={name} size={size} />
    </span>
  )
}
