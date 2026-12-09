'use client'

import Link from 'next/link'
import { usePostComments } from '@/services/posts'
import { CommentInput } from './comment-input'
import { PostCommentCard } from './post-comment-card'

/** How many comments the post page shows before "View all". */
const ROW_LIMIT = 10

export const commentsHref = (postId: string, commentId?: string) =>
  `/post/comments?postId=${postId}${commentId ? `&commentId=${commentId}` : ''}`

/** The newest comments in a row, with a field to add one. */
export function PostComments({ postId }: { postId: string }) {
  const { data, isLoading, isError } = usePostComments(postId)
  const comments = data?.data.slice(0, ROW_LIMIT) ?? []

  return (
    <section className="border-b border-[#F1F1F1] py-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[14px] font-bold text-black">Comments</h2>
        {comments.length > 0 && (
          <Link
            href={commentsHref(postId)}
            className="text-[12px] font-medium text-black underline underline-offset-4"
          >
            View all
          </Link>
        )}
      </div>

      {isError ? (
        <p className="mb-4 text-[14px] font-medium text-[#6B7280]">
          Comments could not load right now.
        </p>
      ) : comments.length > 0 ? (
        <div className="scrollbar-hide -mx-4 mb-4 flex gap-3 overflow-x-auto px-4 py-1">
          {comments.map((comment) => (
            <PostCommentCard
              key={comment._id}
              comment={comment}
              showMoreHref={commentsHref(postId, comment._id)}
            />
          ))}
        </div>
      ) : (
        !isLoading && (
          <p className="mb-4 text-[14px] font-medium text-[#6B7280]">No comments yet</p>
        )
      )}

      <CommentInput postId={postId} />
    </section>
  )
}
