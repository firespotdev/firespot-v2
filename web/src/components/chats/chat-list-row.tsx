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
    <Link href={href} className="flex h-13 items-center gap-2 py-0.5 active:opacity-70">
      <ChatAvatar
        imageUrl={chat.counterpart.imageUrl}
        name={chat.counterpart.name}
        ownerId={chat.counterpart.id}
        size={40}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-0.5">
          <span className="truncate text-[14px] leading-[18px] font-bold text-[#111827]">
            {chat.counterpart.name}
          </span>
          <VerifiedBadge
            level={chat.counterpart.verificationLevel}
            className="[&_svg]:h-4 [&_svg]:w-4"
          />
        </span>
        <span className="truncate text-[13px] leading-[18px] font-medium text-black/50">
          {chat.lastMessage.preview}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={cn(
            'px-1 text-[12px] leading-4 font-medium',
            unread ? 'text-[#26B2FF]' : 'text-black/50',
          )}
        >
          {listTime(chat.lastMessage.createdAt)}
        </span>
        <span className="flex size-4 items-center justify-center">
          {unread && <span className="size-1.5 rounded-full bg-[#26B2FF]" aria-label="Unread" />}
        </span>
      </span>
    </Link>
  )
}
