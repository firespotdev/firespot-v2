import Link from 'next/link'
import { VerifiedBadge } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { ChatListItem } from '@/services/chats'
import { ChatAvatar } from './chat-avatar'
import { listTime } from './chat-time'

/** One chat in the list: who, their last message, when, and an unread dot. */
export function ChatListRow({ chat, href }: { chat: ChatListItem; href: string }) {
  const unread = chat.unread > 0
  return (
    <Link href={href} className="flex h-14 items-center gap-2 px-3 active:bg-black/5">
      <ChatAvatar imageUrl={chat.counterpart.imageUrl} name={chat.counterpart.name} size={42} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-[16px] leading-5 font-bold text-[#111827]">
              {chat.counterpart.name}
            </span>
            <VerifiedBadge
              level={chat.counterpart.verificationLevel}
              className="[&_svg]:h-4 [&_svg]:w-4"
            />
          </span>
          <span
            className={cn(
              'shrink-0 text-[13px] leading-5',
              unread ? 'text-[#38B6FF]' : 'text-[#9CA3AF]',
            )}
          >
            {listTime(chat.lastMessage.createdAt)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-3">
          <span className="truncate text-[15px] leading-5 text-[#6B7280]">
            {chat.lastMessage.preview}
          </span>
          {unread && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#38B6FF]" aria-label="Unread" />
          )}
        </span>
      </span>
    </Link>
  )
}
