import { Suspense } from 'react'
import { ChatScreen } from '@/components/chats'

export default function ShopChatPage() {
  return (
    <Suspense fallback={<div className="h-dvh bg-white" />}>
      <ChatScreen side="shop" basePath="/messages" />
    </Suspense>
  )
}
