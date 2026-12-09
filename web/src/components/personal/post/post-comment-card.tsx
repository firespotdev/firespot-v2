import Link from 'next/link'
import { MerchantAvatar } from '@/components/layout'
import type { PostComment } from '@/services/posts'

/** Avatar with the grey ring the post page uses, then name and location. */
export function CommentAuthor({ comment }: { comment: PostComment }) {
  const name = comment.author?.name || 'Firespot user'
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="shrink-0 rounded-full border-2 border-[#D9DEE6] p-0.5">
        <MerchantAvatar profilePhotoUrl={comment.author?.imageUrl} alt={name} size={30} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[16px] font-bold text-black">{name}</span>
        {comment.author?.location && (
          <span className="block truncate text-[14px] font-medium text-[#6B7280]">
            {comment.author.location}
          </span>
        )}
      </span>
    </div>
  )
}

/** One comment in the post page's row; Show more opens it in the full list. */
export function PostCommentCard({
  comment,
  showMoreHref,
}: {
  comment: PostComment
  showMoreHref: string
}) {
  return (
    <article className="flex h-40 w-[320px] max-w-[85vw] shrink-0 flex-col rounded-[16px] border border-[#F1F1F1] bg-white p-3 shadow-[0px_2px_8px_0px_#0000000A]">
      <CommentAuthor comment={comment} />
      <p className="mt-3 line-clamp-3 text-[16px] leading-snug break-words text-[#545F6C]">
        {comment.text}
      </p>
      <Link
        href={showMoreHref}
        className="mt-auto self-start text-[14px] font-medium text-black underline underline-offset-4"
      >
        Show more
      </Link>
    </article>
  )
}
