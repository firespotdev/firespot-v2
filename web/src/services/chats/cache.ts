import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import type { ChatMessage, ChatMessagesPage } from './chatsApi'

export const chatsListKey = ['chats'] as const
export const chatKey = (id: string) => ['chat', id] as const
export const chatMessagesKey = (id: string) => ['chat-messages', id] as const

/**
 * Puts a new message at the newest end of a loaded chat. The sender gets it
 * twice (the send response and the live update), so it's added only once.
 */
export function addMessageToCache(client: QueryClient, message: ChatMessage) {
  client.setQueryData<InfiniteData<ChatMessagesPage>>(
    chatMessagesKey(message.conversationId),
    (current) => {
      if (!current) return current
      const known = current.pages.some((page) =>
        page.data.some((item) => item._id === message._id),
      )
      if (known) return current
      const [newest, ...older] = current.pages
      return {
        ...current,
        pages: [{ ...newest, data: [message, ...newest.data] }, ...older],
      }
    },
  )
}
