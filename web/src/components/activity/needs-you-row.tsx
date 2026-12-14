import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'

interface NeedsYouRowProps {
  href: string
  imageUrl?: string
  imageAlt: string
  title: string
  line: string
  onNavigate?: () => void
}

/** One "Needs you" row, as on Figma's Activity: ringed photo, two lines, chevron. */
export function NeedsYouRow({
  href,
  imageUrl,
  imageAlt,
  title,
  line,
  onNavigate,
}: NeedsYouRowProps) {
  return (
    <Link href={href} onClick={onNavigate} className="flex items-center gap-2 py-0.5">
      <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-[#D1D5DB]">
        <MerchantAvatar profilePhotoUrl={imageUrl} alt={imageAlt} size={40} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-4.5 font-bold text-[#111827]">
          {title}
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-4.5 font-medium text-black/50">
          {line}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#BDBDBD]" />
    </Link>
  )
}
