'use client'

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  ChatsApi,
  type ChatSide,
  type SendChatMessage,
} from './chatsApi'
import {
  addMessageToCache,
  chatKey,
  chatMessagesKey,
  chatsListKey,
} from './cache'

export const useChats = (side: ChatSide, search: string) =>
  useQuery({
    queryKey: [...chatsListKey, side, search],
    queryFn: () => ChatsApi.list(side, search),
  })

export const useChat = (id?: string) =>
  useQuery({
    queryKey: chatKey(id ?? ''),
    queryFn: () => ChatsApi.get(id!),
    enabled: Boolean(id),
  })

/** Newest page first; each older page loads as you scroll up. */
export const useChatMessages = (id?: string) =>
  useInfiniteQuery({
    queryKey: chatMessagesKey(id ?? ''),
    queryFn: ({ pageParam }) => ChatsApi.messages(id!, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.data.at(-1)?.createdAt : undefined,
    enabled: Boolean(id),
  })

const useAddSentMessage = () => {
  const client = useQueryClient()
  return (message: Parameters<typeof addMessageToCache>[1]) => {
    addMessageToCache(client, message)
    void client.invalidateQueries({ queryKey: chatsListKey })
  }
}

export const useSendChatMessage = (id: string) => {
  const addSent = useAddSentMessage()
  return useMutation({
    mutationFn: (message: SendChatMessage) => ChatsApi.send(id, message),
    onSuccess: addSent,
  })
}

export const useUploadChatAttachment = (id: string) => {
  const addSent = useAddSentMessage()
  return useMutation({
    mutationFn: (file: File) => ChatsApi.upload(id, file),
    onSuccess: addSent,
  })
}

/** A customer messaging a shop from outside the chat, e.g. from a post. */
export const useSendToShop = (merchantId: string) => {
  const addSent = useAddSentMessage()
  return useMutation({
    mutationFn: (message: SendChatMessage) =>
      ChatsApi.sendToShop(merchantId, message),
    onSuccess: addSent,
  })
}

export const useOpenShopChat = () =>
  useMutation({ mutationFn: (merchantId: string) => ChatsApi.openWithShop(merchantId) })

export const useMarkChatRead = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => ChatsApi.markRead(id),
    onSuccess: () => client.invalidateQueries({ queryKey: chatsListKey }),
  })
}

export const useArchiveChat = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => ChatsApi.archive(id),
    onSuccess: () => client.invalidateQueries({ queryKey: chatsListKey }),
  })
}
