'use client'

import { useRouter } from '@bprogress/next/app'
import { cn } from '@/lib/utils'
import { RING_OPENED_KEY, useNewPost } from '@/services/posts/newPosts'

interface PostRingProps {
  /** Whose posts light the ring. */
  ownerId?: string
  /** Outer size; the photo sits 4px inside it. */
  size: number
  /** Keep a grey ring when there's nothing new, as Needs you does. */
  alwaysShow?: boolean
  children: React.ReactNode
}

/**
 * The gradient ring around someone with a post from the last day you haven't
 * opened. Tapping a lit ring opens that post instead of what the avatar sits in.
 */
export function PostRing({ ownerId, size, alwaysShow = false, children }: PostRingProps) {
  const router = useRouter()
  const { data: newPostId } = useNewPost(ownerId)
  const lit = Boolean(newPostId)

  const openPost = (event: React.SyntheticEvent) => {
    event.preventDefault()
    event.stopPropagation()
    sessionStorage.setItem(RING_OPENED_KEY, newPostId!)
    router.push(`/post?postId=${encodeURIComponent(newPostId!)}&view=full`)
  }

  const ring = (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full p-0.5',
        lit
          ? 'bg-linear-to-br from-[#FB5012] to-[#D72483]'
          : alwaysShow
            ? 'bg-[#D1D5DB]'
            : 'bg-transparent',
      )}
      style={{ width: size, height: size }}
    >
      <span className="grid size-full place-items-center rounded-full bg-white">
        {children}
      </span>
    </span>
  )

  if (!lit) return ring

  // The avatar often sits inside a link or row button, so this can't be a <button>.
  return (
    <span
      role="link"
      tabIndex={0}
      aria-label="View new post"
      className="shrink-0 cursor-pointer rounded-full"
      onClick={openPost}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') openPost(event)
      }}
    >
      {ring}
    </span>
  )
}
