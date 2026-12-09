import Link from 'next/link'
import { Personalcard, Shop } from 'iconsax-reactjs'
import { MerchantAvatar } from '@/components/layout'
import { VerifiedBadge } from '@/components/ui'
import type { ChatDetails } from '@/services/chats'

const PILL =
  'inline-flex h-9 items-center gap-1.5 rounded-[20px] border border-[#DFDFDF]/50 bg-[#F1F1F1] pr-4 pl-3.5 text-[10px] leading-[14px] font-bold tracking-[1px] text-black'

/**
 * The top of a chat. Customers get View shop; the shop gets View profile,
 * when it has the customer on record.
 */
export function ChatIntro({ chat }: { chat: ChatDetails }) {
  const { counterpart } = chat
  const link =
    chat.side === 'customer'
      ? { href: `/business?businessId=${counterpart.id}`, label: 'VIEW SHOP', Icon: Shop }
      : counterpart.profileId
        ? { href: `/customers/${counterpart.profileId}`, label: 'VIEW PROFILE', Icon: Personalcard }
        : null

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <span className="inline-flex rounded-full border border-[#F1F1F1] shadow-[0px_4px_12px_0px_#0000000A]">
          <MerchantAvatar profilePhotoUrl={counterpart.imageUrl} alt={counterpart.name} size={94} />
        </span>
        <div className="flex flex-col items-center gap-0.5">
          <p className="flex items-center gap-1 text-[20px] leading-[26px] font-bold tracking-[-0.4px] text-black">
            {counterpart.name}
            <VerifiedBadge level={counterpart.verificationLevel} className="[&_svg]:h-5 [&_svg]:w-5" />
          </p>
          {chat.responseTime && (
            <p className="text-[14px] leading-5 font-medium text-black/50">{chat.responseTime}</p>
          )}
        </div>
      </div>
      {link && (
        <Link href={link.href} className={PILL}>
          <link.Icon size={16} color="#000000" variant="Linear" />
          {link.label}
        </Link>
      )}
    </div>
  )
}
