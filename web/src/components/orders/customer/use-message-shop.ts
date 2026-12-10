'use client'

import { useRouter } from '@bprogress/next/app'
import { showNotificationToast } from '@/components/ui'
import { useOpenShopChat } from '@/services/chats/hooks'

/** Opens (or starts) the customer's chat with a shop. */
export function useMessageShop() {
  const router = useRouter()
  const open = useOpenShopChat()
  const message = (shopId: string) =>
    open.mutate(shopId, {
      onSuccess: (chat) => router.push(`/chats/view?chatId=${chat._id}`),
      onError: () => showNotificationToast({ message: 'Couldn’t open the chat. Try again.' }),
    })
  return { message, isPending: open.isPending }
}
