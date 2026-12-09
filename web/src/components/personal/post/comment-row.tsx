import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { formatRelativeDate } from '@/lib/utils/date-time'
import type { PostComment } from '@/services/posts'
import { CommentAuthor } from './post-comment-card'

/** One comment in full on the comments page, with delete when allowed. */
export function CommentRow({
  comment,
  highlighted,
  onDelete,
}: {
  comment: PostComment
  highlighted?: boolean
  onDelete: (comment: PostComment) => void
}) {
  return (
    <article
      id={`comment-${comment._id}`}
      className={cn(
        'scroll-mt-20 rounded-[16px] border border-[#F1F1F1] bg-white p-3 shadow-[0px_2px_8px_0px_#0000000A] transition-colors',
        highlighted && 'border-[#D9DEE6] bg-[#F9FAFB]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <CommentAuthor comment={comment} />
        {comment.canDelete && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onDelete(comment)}
            aria-label="Delete comment"
            className="-mt-1 -mr-1 text-[#6B7280] hover:bg-transparent hover:text-[#6B7280] active:bg-gray-100"
          >
            <Trash2 size={18} className="size-4.5" />
          </Button>
        )}
      </div>
      <p className="mt-3 text-[16px] leading-snug break-words whitespace-pre-line text-[#545F6C]">
        {comment.text}
      </p>
      <p className="mt-2 text-[12px] font-medium text-[#9CA3AF]">
        {formatRelativeDate(comment.createdAt)}
      </p>
    </article>
  )
}
