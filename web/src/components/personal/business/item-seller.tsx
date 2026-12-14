'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout'
import { VerifiedBadge } from '@/components/ui'
import type { PublicBusinessProfile } from '@/services/business-profile'
import type { Product } from '@/services/products/productsApi'
import { ProductCard, itemDetailsHref } from './product-card'

const businessHref = (businessId: string) =>
  `/business?businessId=${encodeURIComponent(businessId)}`

export function AboutSeller({ business }: { business: PublicBusinessProfile }) {
  const location = [business.mainAddress?.city, business.mainAddress?.state]
    .filter(Boolean)
    .join(', ')
  const sold = business.stats.itemsSold ?? 0
  const details = [
    location,
    sold > 0 && `${sold} ${sold === 1 ? 'item' : 'items'} sold`,
  ]
    .filter(Boolean)
    .join(' • ')

  return (
    <section className="border-b border-[#F1F1F1] bg-white px-3 pt-3 pb-4">
      <h2 className="mb-2 text-[14px] leading-4.5 font-bold text-[#111827]">
        About seller
      </h2>
      <Link
        href={businessHref(business.id)}
        className="flex items-center gap-2 rounded-xl border-2 border-[#F3F4F6] bg-white px-3 py-2 shadow-[0px_4px_8px_0px_#0000000A] transition-colors active:bg-[#F8F9FA]"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-[#D1D5DB]">
          <MerchantAvatar
            profilePhotoUrl={business.businessImageUrl}
            alt={business.businessName}
            size={40}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span className="truncate text-[15px] font-bold text-black">
              {business.businessName}
            </span>
            <VerifiedBadge
              level={business.verificationLevel}
              className="[&_svg]:h-4 [&_svg]:w-4"
            />
          </span>
          {details && (
            <span className="mt-0.5 block truncate text-[13px] leading-4.5 font-medium text-black/50">
              {details}
            </span>
          )}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#B8B8B8]" />
      </Link>
    </section>
  )
}

export function MoreFromSeller({
  businessId,
  products,
  onAdd,
}: {
  businessId: string
  products: Product[]
  onAdd?: (product: Product) => void
}) {
  if (products.length === 0) return null

  return (
    <section className="bg-white px-3 pt-3 pb-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[14px] font-bold text-black">
          More from this seller
        </h2>
        <Link
          href={businessHref(businessId)}
          className="text-[12px] font-medium text-black underline underline-offset-2"
        >
          View all
        </Link>
      </div>
      <div className="scrollbar-hide -mx-3 flex gap-2.75 overflow-x-auto px-3">
        {products.map((product) => (
          <div key={product._id} className="w-40 shrink-0">
            <ProductCard
              product={product}
              href={itemDetailsHref(businessId, product._id)}
              onAdd={onAdd && (() => onAdd(product))}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
