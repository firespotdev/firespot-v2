import { Suspense } from 'react'
import { ChatScreen } from '@/components/chats'

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="h-dvh bg-white" />}>
      <ChatScreen side="customer" basePath="/chats" />
    </Suspense>
  )
}
