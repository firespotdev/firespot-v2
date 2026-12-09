'use client'

import { useState } from 'react'
import { PaperPlaneRightIcon } from '@phosphor-icons/react'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import { POST_COMMENT_MAX, useAddPostComment } from '@/services/posts'

const apiMessage = (error: unknown) =>
  (error as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message

/** "Add a comment": a rounded field with a send button once there's text. */
export function CommentInput({ postId }: { postId: string }) {
  const [text, setText] = useState('')
  const addComment = useAddPostComment(postId)
  const trimmed = text.trim()

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!trimmed || addComment.isPending) return
    addComment.mutate(trimmed, {
      onSuccess: () => setText(''),
      onError: (error) => {
        const message = apiMessage(error)
        showNotificationToast({
          message: (Array.isArray(message) ? message[0] : message) || 'Could not post your comment. Try again.',
          mode: 'error',
        })
      },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="relative">
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={POST_COMMENT_MAX}
        placeholder="Add a comment"
        aria-label="Add a comment"
        className="h-9 rounded-full border-[#E5E7EB] bg-[#F0F1F3] pr-12 text-[16px] shadow-none md:text-[16px]"
      />
      {trimmed && (
        <Button
          type="submit"
          size="icon-sm"
          disabled={addComment.isPending}
          aria-label="Post comment"
          className="absolute top-1/2 right-1 size-7 -translate-y-1/2 disabled:opacity-60"
        >
          {addComment.isPending ? (
            <Spinner />
          ) : (
            <PaperPlaneRightIcon size={14} weight="fill" className="size-3.5" />
          )}
        </Button>
      )}
    </form>
  )
}
