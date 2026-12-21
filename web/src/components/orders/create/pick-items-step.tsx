'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { ItemsTab, type ProductBlock } from '@/components/sales/ItemsTab'
import { MerchantAvatar } from '@/components/layout/MerchantAvatar'
import { Button } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import { useProducts } from '@/services/products/hooks'
import type { Product } from '@/services/products/productsApi'
import type { DraftLine } from '@/services/orders'
import { availableOf, quantityOf, type PickedVariant } from './order-lines'

interface PickItemsStepProps {
  customer: { name?: string; photoUrl?: string }
  lines: DraftLine[]
  onAdd: (product: Product, variant: PickedVariant | undefined, quantity: number) => void
  onReview: () => void
  onClose: () => void
}

const groupByCategory = (products: Product[]) =>
  products.reduce<Record<string, Product[]>>((groups, product) => {
    const name =
      typeof product.categoryId === 'object' ? product.categoryId.name : 'Uncategorised'
    return { ...groups, [name]: [...(groups[name] ?? []), product] }
  }, {})

/** "Pick items": the shop's catalogue, the same list as recording a sale. */
export function PickItemsStep({ customer, lines, onAdd, onReview, onClose }: PickItemsStepProps) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const [activeCategory, setActiveCategory] = useState('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearchActive, setIsSearchActive] = useState(false)
  const { data: products = [], isLoading } = useProducts({
    search: searchQuery,
    categoryId: isSearchActive || activeCategory === 'All' ? undefined : activeCategory,
  })
  const count = lines.length

  const blockOf = (product: Product): ProductBlock | null => {
    const available = availableOf(product)
    if (available === 0) return 'out-of-stock'
    return quantityOf(lines, product._id) >= available ? 'all-picked' : null
  }

  const addTapped = (product: Product) => {
    if (blockOf(product)) return
    if (product.variants?.length) {
      openDrawer({
        type: 'variant-selector',
        props: {
          product,
          onAdd: (variant: PickedVariant, quantity: number) => onAdd(product, variant, quantity),
          cartQuantity: quantityOf(lines, product._id),
          maxQuantity: availableOf(product) - quantityOf(lines, product._id),
        },
      })
      return
    }
    onAdd(product, undefined, 1)
  }

  return (
    <div className="relative flex h-[80dvh] min-h-0 w-full flex-col bg-white font-satoshi">
      <header className="flex shrink-0 items-center gap-3 px-4 pt-3 pb-2">
        <MerchantAvatar profilePhotoUrl={customer.photoUrl} alt={customer.name ?? ''} />
        <p className="min-w-0 flex-1 truncate text-[17px] font-bold text-black">
          {customer.name || 'New order'}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
        >
          <ChevronDown className="size-6" />
        </Button>
      </header>

      <ItemsTab
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isSearchActive={isSearchActive}
        setIsSearchActive={setIsSearchActive}
        activeCategory={activeCategory}
        setActiveCategory={setActiveCategory}
        products={products}
        isLoading={isLoading}
        getProductCartQuantity={(id) => quantityOf(lines, id)}
        handleProductAddTapped={addTapped}
        getProductBlock={blockOf}
        getGroupedProducts={() => groupByCategory(products)}
        openDrawer={openDrawer}
      />

      {count > 0 && (
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#F4F6F8] bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-col">
            <p className="text-[15px] font-bold text-black">
              {count} item{count === 1 ? '' : 's'} selected
            </p>
            <Button
              type="button"
              variant="ghost"
              onClick={onReview}
              className="h-auto w-auto justify-start gap-0.5 p-0 text-[13px] font-medium text-[#6B7280] hover:bg-transparent"
            >
              View selection
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
          <Button type="button" onClick={onReview} className="w-auto rounded-full px-7">
            Review order
          </Button>
        </footer>
      )}
    </div>
  )
}
