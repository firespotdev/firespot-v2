import { MerchantAvatar } from '@/components/layout'

/**
 * A picture inside the 2px ring used across chats; the ring adds 8px. The ring
 * turns to the new-post gradient when the other side has a post you haven't seen.
 */
export function ChatAvatar({
  imageUrl,
  name,
  size,
  ownerId,
  className,
}: {
  imageUrl?: string
  name: string
  size: number
  ownerId?: string
  className?: string
}) {
  return (
    <MerchantAvatar
      profilePhotoUrl={imageUrl}
      alt={name}
      size={size + 8}
      ownerId={ownerId}
      alwaysRing
      className={className}
    />
  )
}
