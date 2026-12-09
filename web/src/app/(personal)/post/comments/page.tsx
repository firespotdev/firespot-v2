'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { BackButton, LoaderCircle, showNotificationToast } from '@/components/ui'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useSafeBack } from '@/hooks/use-safe-back'
import { CommentInput } from '@/components/personal/post/comment-input'
import { CommentRow } from '@/components/personal/post/comment-row'
import {
  type PostComment,
  useDeletePostComment,
  usePostComments,
} from '@/services/posts'

function CommentsContent() {
  const params = useSearchParams()
  const postId = params.get('postId') || ''
  const focusId = params.get('commentId')
  const goBack = useSafeBack(`/post?postId=${postId}`)
  const { data, isLoading, isError } = usePostComments(postId)
  const deleteComment = useDeletePostComment(postId)
  const [deleting, setDeleting] = useState<PostComment | null>(null)
  const comments = data?.data ?? []
  const hasComments = comments.length > 0

  // "Show more" on the post page lands on that comment.
  useEffect(() => {
    if (!focusId || !hasComments) return
    document
      .getElementById(`comment-${focusId}`)
      ?.scrollIntoView({ block: 'start' })
  }, [focusId, hasComments])

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await deleteComment.mutateAsync(deleting._id)
      setDeleting(null)
      showNotificationToast({ message: 'Comment deleted', mode: 'success' })
    } catch {
      showNotificationToast({ message: 'Could not delete the comment. Try again.', mode: 'error' })
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-white font-satoshi">
      <header className="sticky top-0 z-40 flex h-[54px] items-center justify-between border-b border-[#EBEBEB] bg-white px-4">
        <BackButton
          onClick={goBack}
          label="Go back"
          iconSize={24}
          className="h-10 w-10 rounded-full active:bg-gray-100"
        />
        <h1 className="text-[16px] font-bold text-black">
          Comments{data?.meta.total ? ` (${data.meta.total})` : ''}
        </h1>
        <span className="w-10" aria-hidden />
      </header>

      <main className="flex flex-1 flex-col px-4 pt-4 pb-24">
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <LoaderCircle />
          </div>
        ) : isError ? (
          <p className="py-12 text-center text-[14px] font-medium text-[#6B7280]">
            Comments could not load right now.
          </p>
        ) : hasComments ? (
          <div className="space-y-3">
            {comments.map((comment) => (
              <CommentRow
                key={comment._id}
                comment={comment}
                highlighted={comment._id === focusId}
                onDelete={setDeleting}
              />
            ))}
          </div>
        ) : (
          <p className="py-12 text-center text-[14px] font-medium text-[#6B7280]">
            No comments yet
          </p>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-125 border-t border-[#F1F1F1] bg-white px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <CommentInput postId={postId} />
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this comment?"
        description="It will be removed from the post for everyone."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        isLoading={deleteComment.isPending}
      />
    </div>
  )
}

export default function PostCommentsPage() {
  return (
    <Suspense fallback={<div className="h-dvh bg-white" />}>
      <CommentsContent />
    </Suspense>
  )
}
