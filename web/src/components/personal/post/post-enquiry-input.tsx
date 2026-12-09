'use client'

import { useState } from 'react'
import { ArrowUpIcon, ChatsCircleIcon } from '@phosphor-icons/react'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import { cn } from '@/lib/utils'
import { CHAT_MESSAGE_MAX, useSendToShop } from '@/services/chats'

/** Messages the shop about this post without leaving the page. */
export function PostEnquiryInput({
  postId,
  merchantId,
  shopName,
}: {
  postId: string
  merchantId: string
  shopName: string
}) {
  const [text, setText] = useState('')
  const send = useSendToShop(merchantId)
  const trimmed = text.trim()

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!trimmed || send.isPending) return
    send.mutate(
      { type: 'text', text: trimmed, postId },
      {
        onSuccess: () => {
          setText('')
          showNotificationToast({ message: `Sent to ${shopName}`, mode: 'success' })
        },
        onError: () =>
          showNotificationToast({
            message: 'Could not send your message. Try again.',
            mode: 'error',
          }),
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="relative min-w-0 flex-1">
      <ChatsCircleIcon
        size={20}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#8E8E93]"
      />
      <Input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={CHAT_MESSAGE_MAX}
        enterKeyHint="send"
        placeholder="Make enquiries"
        aria-label="Make enquiries"
        className={cn(
          'h-[37px] truncate rounded-full border-[#E5E7EB] bg-[#EFF0F2] pl-[38px] text-[16px] shadow-none placeholder:font-normal placeholder:text-[#8E8E93] md:text-[16px]',
          trimmed ? 'pr-10' : 'pr-3',
        )}
      />
      {trimmed && (
        <Button
          type="submit"
          size="icon-sm"
          disabled={send.isPending}
          aria-label="Send enquiry"
          className="absolute top-1/2 right-1 size-7 -translate-y-1/2 bg-[#38B6FF] text-white hover:bg-[#38B6FF]"
        >
          {send.isPending ? <Spinner /> : <ArrowUpIcon size={16} weight="bold" className="size-4" />}
        </Button>
      )}
    </form>
  )
}
