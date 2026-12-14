'use client'

import Image from 'next/image'
import { ChevronRight } from 'lucide-react'
import { VerifiedBadge } from '@/components/ui'
import { MerchantAvatar } from '@/components/layout'
import type { CustomerSale } from '@/services/sales/interface'
import {
  resolveSaleMerchant,
  saleActivitySubtitle,
} from '@/lib/utils/customer-sale'
import { cn, formatCurrency } from '@/lib/utils'
import { getBusinessImageUrl } from '@/lib/utils/business-image'

interface ActivityRowProps {
  sale: CustomerSale
  onOpen: (sale: CustomerSale) => void
}

export function ActivityRow({ sale, onOpen }: ActivityRowProps) {
  const isPending = sale.status === 'PENDING'
  const Row = isPending ? 'div' : 'button'
  const merchant = resolveSaleMerchant(sale)
  const businessName = merchant.businessName || 'Merchant'
  const subtitle = isPending ? 'Payment awaiting confirmation' : saleActivitySubtitle(sale)
  const isComment = subtitle?.toLowerCase().includes('comment')
  const isEnquiry = subtitle?.toLowerCase().includes('enquiry')
  const isFollow = subtitle?.toLowerCase().includes('follow')

  return (
    <Row
      type={isPending ? undefined : 'button'}
      onClick={isPending ? undefined : () => onOpen(sale)}
      className={cn('w-full flex items-center gap-3 text-left', !isPending && 'cursor-pointer')}
    >
      <MerchantAvatar
        profilePhotoUrl={getBusinessImageUrl(merchant)}
        alt={businessName}
        size={48}
        ownerId={merchant.id}
      />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          <p className="text-[14px] font-bold text-black truncate">
            {businessName}
          </p>
          <VerifiedBadge level={merchant.verificationLevel} />
        </div>
        <p className="text-xs font-medium text-[#00000066] truncate mt-0.5">
          {subtitle}
        </p>
      </div>

      {isComment ? (
        <div className="w-12 h-12 rounded-[8px] overflow-hidden bg-gray-100 shrink-0 border border-[#F1F1F1]">
          <Image
            src="/images/default_avatar.png"
            alt=""
            width={48}
            height={48}
            className="w-full h-full object-cover"
          />
        </div>
      ) : isEnquiry || isFollow ? (
        <ChevronRight className="w-4 h-4 text-[#C7C7CC] shrink-0" />
      ) : (
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right">
            <p className="text-[14px] font-bold text-black">
              ₦{formatCurrency(sale.amount || 0)}
            </p>
            <p className={cn("text-xs font-medium mt-0.5", isPending ? "text-[#BB8123]" : "text-[#24C166]")}>{isPending ? "Unconfirmed" : "Paid"}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-[#C7C7CC]" />
        </div>
      )}
    </Row>
  )
}
