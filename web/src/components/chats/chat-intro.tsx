import Link from 'next/link'
import { StorefrontIcon } from '@phosphor-icons/react'
import { MerchantAvatar } from '@/components/layout'
import { VerifiedBadge } from '@/components/ui'
import type { ChatDetails } from '@/services/chats'

/** The top of a chat: who you're talking to, and for customers, their shop. */
export function ChatIntro({ chat }: { chat: ChatDetails }) {
  const { counterpart } = chat
  return (
    <div className="flex flex-col items-center py-4 text-center">
      <span className="inline-flex rounded-full border border-[#F1F1F1] bg-white shadow-[0px_6px_16px_0px_#0000000F]">
        <MerchantAvatar profilePhotoUrl={counterpart.imageUrl} alt={counterpart.name} size={94} />
      </span>
      <p className="mt-4 flex items-center gap-1 text-[20px] leading-tight font-bold text-black">
        {counterpart.name}
        <VerifiedBadge level={counterpart.verificationLevel} className="[&_svg]:h-5 [&_svg]:w-5" />
      </p>
      {chat.responseTime && (
        <p className="mt-1 text-[15px] text-[#8E8E93]">{chat.responseTime}</p>
      )}
      {chat.side === 'customer' && (
        <Link
          href={`/business?businessId=${counterpart.id}`}
          className="mt-5 inline-flex h-[35px] items-center gap-2 rounded-full border border-[#E5E7EB] bg-[#EFEFF1] px-4 text-[11px] font-bold tracking-[1.5px] text-black"
        >
          <StorefrontIcon size={18} className="size-4.5" />
          VIEW SHOP
        </Link>
      )}
    </div>
  )
}
