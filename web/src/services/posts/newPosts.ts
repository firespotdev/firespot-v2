import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/utils/axios'
import { useAuthStore } from '@/services/auth'

/** The most authors one lookup asks about; the API takes up to 100. */
const BATCH_LIMIT = 100
const NEW_POST_KEY = 'new-post'
/** The post a ring tap opened, so closing it can step back to where it was tapped. */
export const RING_OPENED_KEY = 'firespot:ring-opened-post'

type Resolve = (postId: string | null) => void

let waiting = new Map<string, Resolve[]>()
let flushTimer: ReturnType<typeof setTimeout> | undefined

/** Each author's newest post from the last day that you haven't opened. */
async function fetchNewPosts(authorIds: string[]): Promise<Record<string, string>> {
  const { data } = await apiClient.get<Record<string, string>>('/posts/new', {
    params: { authors: authorIds.join(',') },
  })
  return data ?? {}
}

async function flush() {
  const batch = waiting
  waiting = new Map()
  flushTimer = undefined
  const ids = [...batch.keys()]
  for (let start = 0; start < ids.length; start += BATCH_LIMIT) {
    const chunk = ids.slice(start, start + BATCH_LIMIT)
    // A failed lookup just means no ring; the avatar still shows.
    const found = await fetchNewPosts(chunk).catch(() => ({}) as Record<string, string>)
    chunk.forEach((id) => batch.get(id)?.forEach((resolve) => resolve(found[id] ?? null)))
  }
}

/** Avatars on one screen ask together: their lookups share one request. */
function loadNewPost(authorId: string): Promise<string | null> {
  return new Promise((resolve) => {
    waiting.set(authorId, [...(waiting.get(authorId) ?? []), resolve])
    flushTimer ??= setTimeout(flush, 0)
  })
}

/** The id of `authorId`'s newest unseen post from the last day, or null. */
export function useNewPost(authorId?: string) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  return useQuery({
    queryKey: [NEW_POST_KEY, authorId],
    queryFn: () => loadNewPost(authorId!),
    enabled: isAuthenticated && Boolean(authorId),
    staleTime: 60_000,
  })
}

/** Opening a post turns off its author's ring for you. */
export function useMarkPostViewed() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (postId: string) => {
      await apiClient.post(`/posts/${postId}/view`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [NEW_POST_KEY] }),
  })
}

/** Records a signed-in view once, when the post has loaded. */
export function useRecordPostView(postId?: string) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const { mutate } = useMarkPostViewed()
  const recorded = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isAuthenticated || !postId || recorded.current === postId) return
    recorded.current = postId
    mutate(postId)
  }, [isAuthenticated, postId, mutate])
}

/** Most of a full-screen post must be on screen before it counts as seen. */
const SEEN_THRESHOLD = 0.6

/** Records a view once the element the returned ref is on has been scrolled to. */
export function useRecordPostViewWhenSeen(postId: string) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [seen, setSeen] = useState(false)
  useRecordPostView(seen ? postId : undefined)
  useEffect(() => {
    if (!node || seen) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true)
      },
      { threshold: SEEN_THRESHOLD },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, seen])
  return setNode
}
