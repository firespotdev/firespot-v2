'use client'

import {
  ArrowsClockwiseIcon,
  BookmarkSimpleIcon,
  ChatsCircleIcon,
  ShoppingBagIcon,
} from '@phosphor-icons/react'
import { Button, Input, showNotificationToast } from '@/components/ui'
import { useSavedPostToggle } from '@/components/saved/use-saved-toggles'
import { usePostEngagement, useSetReposted } from '@/services/posts'
import { cn } from '@/lib/utils'

const compactCount = (value: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
    .format(value)
    .toLowerCase()

function CountButton({
  label,
  count,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  count?: number
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      className="h-10 w-auto gap-2.5 rounded-none px-0 font-normal text-black hover:bg-transparent hover:text-black disabled:opacity-40 has-[>svg]:px-0"
    >
      {children}
      <span className="min-w-2 text-[16px] tabular-nums">
        {count === undefined ? '' : compactCount(count)}
      </span>
    </Button>
  )
}

/** The post page's bottom bar: enquiries, save, repost and the order. */
export function PostActionBar({
  postId,
  orderCount,
  onViewOrder,
}: {
  postId: string
  orderCount: number
  onViewOrder: () => void
}) {
  const savedPosts = useSavedPostToggle()
  const engagement = usePostEngagement(postId).data
  const setReposted = useSetReposted(postId)
  const isSaved = savedPosts.isSaved(postId)
  const reposted = Boolean(engagement?.reposted)

  const toggleRepost = () =>
    setReposted.mutate(!reposted, {
      onError: () =>
        showNotificationToast({ message: 'Could not update your repost. Try again.', mode: 'error' }),
    })

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-w-125 items-center gap-4 border-t border-[#F1F1F1] bg-white py-2.5 pr-4 pl-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <div className="relative min-w-0 flex-1">
        <ChatsCircleIcon
          size={20}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#8E8E93]"
        />
        {/* Enquiries aren't built yet: the field explains that instead of opening the keyboard. */}
        <Input
          readOnly
          placeholder="Make enquiries"
          aria-label="Make enquiries"
          onFocus={(event) => {
            event.currentTarget.blur()
            showNotificationToast({ message: 'Coming soon' })
          }}
          className="h-[37px] cursor-pointer truncate rounded-full border-[#E5E7EB] bg-[#EFF0F2] pr-3 pl-[38px] text-[16px] shadow-none placeholder:font-normal placeholder:text-[#8E8E93] md:text-[16px]"
        />
      </div>

      <div className="flex shrink-0 items-center gap-4">
        <CountButton
          label={isSaved ? 'Unsave post' : 'Save post'}
          count={engagement?.saveCount}
          pressed={isSaved}
          onClick={() => savedPosts.toggle(postId)}
        >
          <BookmarkSimpleIcon size={24} weight={isSaved ? 'fill' : 'bold'} className="size-6" />
        </CountButton>
        <CountButton
          label={reposted ? 'Undo repost' : 'Repost'}
          count={engagement?.repostCount}
          pressed={reposted}
          disabled={!engagement}
          onClick={toggleRepost}
        >
          <ArrowsClockwiseIcon
            size={24}
            weight="bold"
            className={cn('size-6', reposted && 'text-[#5FBF73]')}
          />
        </CountButton>
        <CountButton
          label="View your order"
          count={orderCount}
          disabled={orderCount === 0}
          onClick={onViewOrder}
        >
          <ShoppingBagIcon size={24} weight="bold" className="size-6" />
        </CountButton>
      </div>
    </footer>
  )
}
