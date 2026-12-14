'use client'

import { useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { DotsThreeIcon } from '@phosphor-icons/react'
import { BackButton, Button, LoaderCircle, VerifiedBadge } from '@/components/ui'
import { useAuthStore } from '@/services/auth'
import { useChat, useChatMessages, useMarkChatRead, type ChatSide } from '@/services/chats'
import { ChatAvatar } from './chat-avatar'
import { ChatComposer } from './chat-composer'
import { ChatIntro } from './chat-intro'
import { ChatMessages } from './chat-messages'
import { cn } from '@/lib/utils'
import { useChatShopOptions } from './use-chat-shop-options'

/** One conversation, from either side. Only the shop gets the ⋯ menu. */
export function ChatScreen({ side, basePath }: { side: ChatSide; basePath: string }) {
  const router = useRouter()
  const chatId = useSearchParams().get('chatId') ?? ''
  const myId = useAuthStore((state) => state.user?.id)
  const { data: chat, isLoading, isError } = useChat(chatId || undefined)
  const messagesQuery = useChatMessages(chatId || undefined)
  const { mutate: markRead } = useMarkChatRead()
  const isShop = chat?.side === 'shop'
  const options = useChatShopOptions(chatId, isShop)

  const messages = useMemo(
    () => (messagesQuery.data?.pages ?? []).flatMap((page) => page.data).reverse(),
    [messagesQuery.data],
  )
  const newestId = messages.at(-1)?._id

  // Reading the chat clears its unread count, including for messages that arrive while open.
  useEffect(() => {
    if (chat && newestId) markRead(chat._id)
  }, [chat, newestId, markRead])

  const { fetchNextPage, hasNextPage, isFetchingNextPage } = messagesQuery
  const loadOlder = useCallback(() => void fetchNextPage(), [fetchNextPage])

  if (isLoading || (chat && messagesQuery.isLoading)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white">
        <LoaderCircle innerBg="#FFFFFF" />
      </div>
    )
  }

  if (!chat || isError || chat.side !== side) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white px-8 text-center font-satoshi">
        <p className="text-[16px] font-bold text-black">This chat isn&apos;t available</p>
        <Button className="h-11 w-auto px-6 text-sm" onClick={() => router.push(basePath)}>
          Go to Chats
        </Button>
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-0 w-full max-w-125 flex-1 flex-col">
        <header className="flex h-13 items-center gap-2 bg-white px-3">
          <BackButton onClick={() => router.push(basePath)} iconSize={24} className="size-8 min-h-8 min-w-8" />
          <ChatAvatar
            imageUrl={chat.counterpart.imageUrl}
            name={chat.counterpart.name}
            ownerId={chat.counterpart.id}
            size={28}
          />
          <span className="ml-0.5 flex min-w-0 flex-1 items-center gap-0.5">
            <span
              className={cn(
                'truncate',
                isShop
                  ? 'text-[14px] leading-[18px] font-bold text-[#111827]'
                  : 'font-sofia-pro text-[15px] leading-4 font-semibold tracking-[-0.4px] text-black',
              )}
            >
              {chat.counterpart.name}
            </span>
            <VerifiedBadge level={chat.counterpart.verificationLevel} className="[&_svg]:h-4 [&_svg]:w-4" />
          </span>
          {isShop && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Options"
              onClick={options.open}
              className="text-black hover:bg-transparent hover:text-black"
            >
              <DotsThreeIcon size={20} weight="bold" className="size-5" />
            </Button>
          )}
        </header>

        <ChatMessages
          messages={messages}
          myId={myId}
          intro={<ChatIntro chat={chat} />}
          hasOlder={Boolean(hasNextPage)}
          loadingOlder={isFetchingNextPage}
          onLoadOlder={loadOlder}
        />

        <ChatComposer chatId={chat._id} />
      </div>
      {options.printCard}
    </div>
  )
}
