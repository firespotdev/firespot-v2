import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { VerifiedBadge } from '@/components/ui/verified-badge'

interface NeedsYouRowProps {
  href: string
  /** Whose new posts light the ring. */
  ownerId?: string
  imageUrl?: string
  imageAlt: string
  title: string
  line: string
  /** Shown after the title when the row is about a shop. */
  badge?: 'PRO' | 'PROMAX' | null
  onNavigate?: () => void
}

/** One "Needs you" row, as on Figma's Activity: ringed photo, two lines, chevron. */
export function NeedsYouRow({
  href,
  ownerId,
  imageUrl,
  imageAlt,
  title,
  line,
  badge,
  onNavigate,
}: NeedsYouRowProps) {
  return (
    <Link href={href} onClick={onNavigate} className="flex items-center gap-2 py-0.5">
      <MerchantAvatar
        profilePhotoUrl={imageUrl}
        alt={imageAlt}
        size={48}
        ownerId={ownerId}
        alwaysRing
      />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-0.5">
          <span className="truncate text-[14px] leading-4.5 font-bold text-[#111827]">
            {title}
          </span>
          <VerifiedBadge level={badge} className="[&_svg]:size-4" />
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-4.5 font-medium text-black/50">
          {line}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#BDBDBD]" />
    </Link>
  )
}
