'use client'

import { useState } from 'react'
import { ArrowUpIcon } from '@phosphor-icons/react'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import { CHAT_MESSAGE_MAX, useSendToShop } from '@/services/chats'

const QUICK_MESSAGES = [
  'Is it still available',
  'How much last?',
  'Show me more pictures',
]

interface ItemMessageSellerProps {
  merchantId: string
  productId: string
  shopName: string
}

/** Asks the shop about this item; the message carries the item card. */
export function ItemMessageSeller({
  merchantId,
  productId,
  shopName,
}: ItemMessageSellerProps) {
  const [text, setText] = useState('')
  const send = useSendToShop(merchantId)
  const trimmed = text.trim()

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!trimmed || send.isPending) return
    send.mutate(
      { type: 'text', text: trimmed, productId },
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
    <section className="border-b border-[#F1F1F1] bg-white px-3 pt-3 pb-4">
      <h2 className="mb-2 text-[14px] leading-4.5 font-bold text-[#111827]">
        Message seller
      </h2>
      <div className="space-y-3 rounded-xl border border-[#F3F4F6] bg-white p-4 shadow-[0px_4px_8px_0px_#0000000A]">
        <div className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4">
          {QUICK_MESSAGES.map((message) => (
            <Button
              key={message}
              type="button"
              variant="secondary"
              onClick={() => setText(message)}
              className="h-9 w-auto shrink-0 rounded-full bg-[#F3F4F6] px-4 text-[13px] font-medium text-[#374151] hover:bg-[#E5E7EB]"
            >
              {message}
            </Button>
          ))}
        </div>
        <form onSubmit={handleSubmit} className="relative">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={CHAT_MESSAGE_MAX}
            enterKeyHint="send"
            placeholder="Send a message"
            aria-label="Send a message"
            className="h-9 rounded-full border-2 border-[#F3F4F6] bg-white pr-10 pl-4 text-[14px] font-medium shadow-[0px_4px_8px_0px_#0000000A] placeholder:text-black/40 md:text-[14px]"
          />
          <Button
            type="submit"
            size="icon-sm"
            disabled={!trimmed || send.isPending}
            aria-label="Send message"
            className="absolute top-1/2 right-1 size-7 -translate-y-1/2 rounded-full bg-[#26B2FF] text-white hover:bg-[#26B2FF] disabled:opacity-100"
          >
            {send.isPending ? <Spinner /> : <ArrowUpIcon weight="bold" className="size-4" />}
          </Button>
        </form>
      </div>
    </section>
  )
}
