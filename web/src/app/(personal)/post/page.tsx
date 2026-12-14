'use client'

import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { MoreHorizontal } from 'lucide-react'
import { BackButton, Button, LoaderCircle, showNotificationToast } from '@/components/ui'
import { useSafeBack } from '@/hooks/use-safe-back'
import { OrderPill } from '@/components/personal/post/order-pill'
import { PostMedia } from '@/components/personal/post/post-media'
import { PostItems } from '@/components/personal/post/post-items'
import { PostPoster } from '@/components/personal/post/post-poster'
import { PostExplore } from '@/components/personal/post/post-explore'
import { PostActionBar } from '@/components/personal/post/post-action-bar'
import { PostComments } from '@/components/personal/post/post-comments'
import { PostViewer } from '@/components/personal/post/post-viewer'
import { usePostOrder } from '@/components/personal/post/use-post-order'
import { useAuthStore } from '@/services/auth'
import { useBusinessProfile } from '@/services/business-profile'
import {
  RING_OPENED_KEY,
  usePostsFeed,
  usePublicPost,
  useRecordPostView,
} from '@/services/posts'
import { usePublicCatalogue } from '@/services/products/hooks'

const EXPLORE_LIMIT = 8

async function sharePost(title: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title, url: window.location.href })
      return
    }
    await navigator.clipboard.writeText(window.location.href)
    showNotificationToast({ message: 'Post link copied', mode: 'success' })
  } catch (error) {
    if ((error as DOMException).name !== 'AbortError') {
      showNotificationToast({ message: 'Could not share this post.', mode: 'error' })
    }
  }
}

function PostPageContent() {
  const searchParams = useSearchParams()
  const postId = searchParams.get('postId') || ''
  const goBack = useSafeBack('/home')
  // A ring tap lands straight in the scrollable viewer; closing it goes back.
  const openedFull = searchParams.get('view') === 'full'
  const [isFullScreen, setIsFullScreen] = useState(openedFull)
  const router = useRouter()
  // Rendered on the client only: useSearchParams keeps this page out of the server render.
  const [fromRing] = useState(
    () => typeof window !== 'undefined' && sessionStorage.getItem(RING_OPENED_KEY) === postId,
  )
  const closeViewer = () => {
    if (!openedFull) return setIsFullScreen(false)
    if (!fromRing) return goBack()
    sessionStorage.removeItem(RING_OPENED_KEY)
    router.back()
  }

  const postQuery = usePublicPost(postId)
  const post = postQuery.data
  const merchantId = post?.merchant?._id
  useRecordPostView(post?._id)
  const myId = useAuthStore((state) => state.user?.id)
  const profileQuery = useBusinessProfile(merchantId)
  const catalogueQuery = usePublicCatalogue(merchantId)
  const feedQuery = usePostsFeed({ mode: 'latest' })

  const business = profileQuery.data
  const catalogue = useMemo(
    () => (catalogueQuery.data?.products ?? []).filter((product) => !product.isArchived),
    [catalogueQuery.data],
  )
  // The post carries light item records; the catalogue has the full ones
  // (options, variants) that ordering needs.
  const postProducts = useMemo(() => {
    const ids = new Set((post?.productIds ?? []).map((item) => item._id))
    return catalogue.filter((product) => ids.has(product._id))
  }, [catalogue, post])
  const morePosts = useMemo(
    () =>
      (feedQuery.data?.data ?? [])
        .filter((item) => item._id !== postId)
        .slice(0, EXPLORE_LIMIT),
    [feedQuery.data, postId],
  )

  const order = usePostOrder(merchantId, business?.serialNumber)

  if (postQuery.isLoading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-white">
        <LoaderCircle />
      </div>
    )
  }

  if (!post) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 text-center font-satoshi">
        <h1 className="text-[20px] font-bold text-black">Post unavailable</h1>
        <p className="mt-1 text-sm font-medium text-[#00000080]">
          This post may have been removed.
        </p>
        <Button
          type="button"
          onClick={goBack}
          className="mt-6 h-11 w-auto px-6 text-sm"
        >
          Go back
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto min-h-dvh max-w-125 bg-white font-satoshi">
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between bg-white px-4">
        <BackButton
          onClick={goBack}
          label="Go back"
          iconSize={24}
          className="h-10 w-10 rounded-full active:bg-gray-100"
        />
        <OrderPill itemCount={order.itemCount} onView={order.openOrder} />
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          onClick={() => void sharePost(post.merchant?.businessName || 'Firespot post')}
          aria-label="Share post"
          className="text-black hover:bg-transparent hover:text-black active:bg-gray-100"
        >
          <MoreHorizontal size={24} className="size-6" />
        </Button>
      </header>

      <main className="px-4 pb-28">
        <PostMedia post={post} onExpand={() => setIsFullScreen(true)} />

        <section className="border-b border-[#F1F1F1] py-5">
          <h1 className="text-[14px] font-bold text-black">
            {post.merchant?.businessName}
          </h1>
          {post.caption && (
            <p className="mt-1 text-[14px] leading-relaxed font-medium whitespace-pre-line text-[#6B7280]">
              {post.caption}
            </p>
          )}
        </section>

        {merchantId && (
          <PostItems
            products={postProducts}
            merchantId={merchantId}
            canOrder={Boolean(business?.serialNumber)}
            onBuyNow={() => order.buyNow(postProducts)}
          />
        )}

        {business && <PostPoster business={business} products={catalogue} />}

        <PostComments postId={postId} />

        <PostExplore posts={morePosts} />
      </main>

      <PostActionBar
        postId={postId}
        orderCount={order.itemCount}
        onViewOrder={order.openOrder}
        enquiry={
          merchantId && merchantId !== myId
            ? { merchantId, shopName: post.merchant?.businessName || 'the shop' }
            : undefined
        }
      />

      {isFullScreen && (
        <PostViewer
          posts={[post, ...morePosts]}
          itemCount={order.itemCount}
          onViewOrder={order.openOrder}
          onClose={closeViewer}
        />
      )}
    </div>
  )
}

export default function PostPage() {
  return (
    <Suspense fallback={<div className="h-dvh bg-white" />}>
      <PostPageContent />
    </Suspense>
  )
}
