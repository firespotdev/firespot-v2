import { apiClient } from '@/lib/utils/axios'

export const CHAT_MESSAGE_MAX = 2000
export const CHAT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024

export type ChatSide = 'customer' | 'shop'
export type ChatMessageType = 'text' | 'image' | 'file' | 'location'

export interface ChatCounterpart {
  id: string
  name: string
  imageUrl?: string
  verificationLevel?: 'PRO' | 'PROMAX' | null
  phoneNumber?: string
  /** Shop side only: the shop's own customer record, for View profile. */
  profileId?: string
}

export interface ChatListItem {
  _id: string
  counterpart: ChatCounterpart
  lastMessage: { preview: string; createdAt: string; fromMe: boolean }
  unread: number
}

export interface ChatDetails {
  _id: string
  side: ChatSide
  counterpart: ChatCounterpart
  /** Customers only, once the shop has a few replies on record. */
  responseTime: string | null
}

export interface ChatMessage {
  _id: string
  conversationId: string
  senderId: string
  type: ChatMessageType
  text: string
  post: { _id: string; caption: string; imageUrl?: string } | null
  product: {
    _id: string
    merchantId: string
    name: string
    imageUrl?: string
  } | null
  attachment: { url: string; name: string; size: number; mimeType: string } | null
  location: { latitude: number; longitude: number } | null
  createdAt: string
}

export interface ChatMessagesPage {
  data: ChatMessage[]
  hasMore: boolean
}

export type SendChatMessage =
  | { type: 'text'; text: string; postId?: string; productId?: string }
  | { type: 'location'; latitude: number; longitude: number }

export const ChatsApi = {
  list: async (side: ChatSide, search: string): Promise<ChatListItem[]> => {
    const { data } = await apiClient.get<ChatListItem[]>('/chats', {
      params: { side, search: search || undefined },
    })
    return data
  },

  get: async (id: string): Promise<ChatDetails> =>
    (await apiClient.get<ChatDetails>(`/chats/${id}`)).data,

  openWithShop: async (merchantId: string): Promise<ChatDetails> =>
    (await apiClient.post<ChatDetails>(`/chats/shops/${merchantId}`)).data,

  messages: async (id: string, before?: string): Promise<ChatMessagesPage> =>
    (
      await apiClient.get<ChatMessagesPage>(`/chats/${id}/messages`, {
        params: { before },
      })
    ).data,

  send: async (id: string, message: SendChatMessage): Promise<ChatMessage> =>
    (await apiClient.post<ChatMessage>(`/chats/${id}/messages`, message)).data,

  sendToShop: async (
    merchantId: string,
    message: SendChatMessage,
  ): Promise<ChatMessage> =>
    (
      await apiClient.post<ChatMessage>(
        `/chats/shops/${merchantId}/messages`,
        message,
      )
    ).data,

  upload: async (id: string, file: File): Promise<ChatMessage> => {
    const formData = new FormData()
    formData.append('file', file)
    return (
      await apiClient.post<ChatMessage>(`/chats/${id}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    ).data
  },

  markRead: async (id: string) => {
    await apiClient.post(`/chats/${id}/read`)
  },

  archive: async (id: string) => {
    await apiClient.post(`/chats/${id}/archive`)
  },
}
