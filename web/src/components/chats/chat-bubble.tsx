import Link from 'next/link'
import { FileTextIcon, MapPinIcon } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'
import type { ChatMessage } from '@/services/chats'
import { fileSize } from './chat-time'

const BUBBLE = 'max-w-[80%] rounded-[18px] px-4 py-[7px] text-[16px] leading-[22px] break-words whitespace-pre-line'

function PostCard({ post }: { post: NonNullable<ChatMessage['post']> }) {
  return (
    <Link
      href={`/post?postId=${post._id}`}
      className="mb-2 flex items-center gap-2.5 rounded-[12px] bg-white/90 p-1.5 pr-3 text-black"
    >
      <span className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] bg-linear-to-br from-[#FB5012] via-[#D72483] to-[#6D3CE8]">
        {post.imageUrl && (
          // Post previews can be hosted by the platform, so a plain img is used.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.imageUrl} alt="" className="h-full w-full object-cover" />
        )}
      </span>
      <span className="line-clamp-2 text-[13px] font-medium text-[#374151]">
        {post.caption || 'View post'}
      </span>
    </Link>
  )
}

function AttachmentCard({
  icon,
  title,
  subtitle,
  href,
  mine,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  href: string
  mine: boolean
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        BUBBLE,
        'flex items-center gap-3',
        mine ? 'self-end bg-[#38B6FF] text-white' : 'self-start bg-[#E9EAEE] text-black',
      )}
    >
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
          mine ? 'bg-white/20' : 'bg-white',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold">{title}</span>
        <span className={cn('block text-[13px]', mine ? 'text-white/80' : 'text-[#6B7280]')}>
          {subtitle}
        </span>
      </span>
    </a>
  )
}

/** One message: text (with the post it asks about), a photo, a file or a location. */
export function ChatBubble({ message, mine }: { message: ChatMessage; mine: boolean }) {
  if (message.type === 'image' && message.attachment) {
    return (
      <a
        href={message.attachment.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn('max-w-[70%] overflow-hidden rounded-[20px] bg-[#E9EAEE]', mine ? 'self-end' : 'self-start')}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={message.attachment.url}
          alt={message.attachment.name}
          loading="lazy"
          className="max-h-72 w-full object-cover"
        />
      </a>
    )
  }

  if (message.type === 'file' && message.attachment) {
    return (
      <AttachmentCard
        mine={mine}
        href={message.attachment.url}
        icon={<FileTextIcon size={22} className="size-5.5" />}
        title={message.attachment.name}
        subtitle={fileSize(message.attachment.size)}
      />
    )
  }

  if (message.type === 'location' && message.location) {
    const { latitude, longitude } = message.location
    return (
      <AttachmentCard
        mine={mine}
        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
        icon={<MapPinIcon size={22} weight="fill" className="size-5.5" />}
        title="Location"
        subtitle="Open in Maps"
      />
    )
  }

  return (
    <div
      className={cn(
        BUBBLE,
        mine ? 'self-end bg-[#38B6FF] text-white' : 'self-start bg-[#E9EAEE] text-black',
      )}
    >
      {message.post && <PostCard post={message.post} />}
      {message.text}
    </div>
  )
}
