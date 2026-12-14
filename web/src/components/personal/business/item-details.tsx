'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useCartCheckout } from '@/components/orders/checkout/use-cart-checkout'
import { Bookmark, Minus, Package, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { showNotificationToast } from '@/components/ui'
import { useAddToPurchase } from '@/hooks/use-add-to-purchase'
import { useVariantSelection } from '@/hooks/use-variant-selection'
import { formatCurrency } from '@/lib/utils'
import { getProductPricing } from '@/lib/utils/product-pricing'
import { useAuthStore } from '@/services/auth'
import type { PublicBusinessProfile } from '@/services/business-profile'
import type { Product } from '@/services/products/productsApi'
import { ItemBuyers } from './item-buyers'
import { ItemMessageSeller } from './item-message-seller'
import { ItemOptionPicker } from './item-option-picker'
import { AboutSeller, MoreFromSeller } from './item-seller'
import { useSavedItemToggle } from '@/components/saved/use-saved-toggles'

function QuantityStepper({
  quantity,
  onChange,
}: {
  quantity: number
  onChange: (quantity: number) => void
}) {
  return (
    <div className="flex shrink-0 items-center">
      <Button
        type="button"
        variant="secondary"
        size="icon"
        onClick={() => onChange(Math.max(1, quantity - 1))}
        disabled={quantity === 1}
        aria-label="Decrease quantity"
        className="rounded-full bg-[#F1F1F1] text-black hover:bg-[#E5E7EB]"
      >
        <Minus className="size-4" />
      </Button>
      <span className="w-9 text-center text-[14px] font-bold text-black">
        {quantity}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="icon"
        onClick={() => onChange(quantity + 1)}
        aria-label="Increase quantity"
        className="rounded-full bg-[#F1F1F1] text-black hover:bg-[#E5E7EB]"
      >
        <Plus className="size-4" />
      </Button>
    </div>
  )
}

interface ItemDetailsProps {
  business: PublicBusinessProfile
  product: Product
  otherProducts: Product[]
  onDone: () => void
}

export function ItemDetails({
  business,
  product,
  otherProducts,
  onDone,
}: ItemDetailsProps) {
  const serialNumber = business.serialNumber
  const { checkout } = useCartCheckout(business.id, serialNumber)
  const { addSelection, addToPurchase } = useAddToPurchase(serialNumber)
  const selection = useVariantSelection(product)
  const [quantity, setQuantity] = useState(1)
  const savedItems = useSavedItemToggle()
  const isSaved = savedItems.isSaved(product._id)
  const myId = useAuthStore((state) => state.user?.id)

  const hasOptions = product.options.length > 0 && product.variants.length > 0
  const price = hasOptions ? selection.price : product.price
  // Same rule as the cards: no discount shown once options differ in price.
  const strikePrice = getProductPricing(product).compareAtPrice
  const canBuy = Boolean(serialNumber) && (!hasOptions || selection.variant)

  const addCurrentSelection = () =>
    addSelection(
      product,
      hasOptions ? selection.purchaseVariant : undefined,
      quantity,
    )

  const addToOrder = () => {
    addCurrentSelection()
    showNotificationToast({
      message: `${product.name} added to your order`,
      mode: 'success',
    })
    onDone()
  }

  const buyNow = () => {
    addCurrentSelection()
    void checkout()
  }

  return (
    <>
      <div className="relative aspect-square w-full bg-[#F4F6F8]">
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name}
            fill
            priority
            sizes="(max-width: 500px) 100vw, 500px"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#9CA3AF]">
            <Package size={48} strokeWidth={1.5} />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 border-b border-[#F1F1F1] bg-white p-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[14px] leading-5 font-bold text-[#111827]">
            {product.name}
          </h1>
          <p className="flex flex-wrap items-baseline gap-x-1 text-[14px] leading-5 font-bold">
            {strikePrice !== null && (
              <span className="text-[#6B7280] line-through">
                NGN {formatCurrency(strikePrice)}
              </span>
            )}
            <span className="text-[#24C166]">NGN {formatCurrency(price)}</span>
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={() => savedItems.toggle(product._id, product.name)}
          disabled={savedItems.isPending}
          aria-pressed={isSaved}
          aria-label={isSaved ? 'Unsave item' : 'Save item'}
          className="shrink-0 rounded-full bg-[#F1F1F1] text-black hover:bg-[#E5E7EB]"
        >
          <Bookmark
            strokeWidth={1.75}
            fill={isSaved ? 'currentColor' : 'none'}
            className="size-4"
          />
        </Button>
      </div>

      <div className={serialNumber ? 'pb-20' : undefined}>
        <section className="space-y-4 border-b border-[#F1F1F1] bg-white px-3 pt-3 pb-4">
          {product.description && (
            <p className="text-[14px] leading-5 font-medium text-[#6B7280]">
              {product.description}
            </p>
          )}

          <ItemBuyers
            businessId={business.id}
            productId={product._id}
            productName={product.name}
          />

          {hasOptions && (
            <ItemOptionPicker
              product={product}
              selected={selection.selected}
              isValueAvailable={selection.isValueAvailable}
              onSelect={selection.selectValue}
            />
          )}
        </section>

        {myId && myId !== business.id && (
          <ItemMessageSeller
            merchantId={business.id}
            productId={product._id}
            shopName={business.businessName}
          />
        )}

        <AboutSeller business={business} />

        <MoreFromSeller
          businessId={business.id}
          products={otherProducts}
          onAdd={serialNumber ? (other) => addToPurchase(other) : undefined}
        />
      </div>

      {serialNumber && (
        <footer className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-125 items-center gap-5 border-t border-[#F1F1F1] bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <QuantityStepper quantity={quantity} onChange={setQuantity} />
          <div className="flex min-w-0 flex-1 gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={addToOrder}
              disabled={!canBuy}
              className="h-10 flex-1 rounded-full bg-[#F1F1F1] px-3 text-[14px] font-bold text-black hover:bg-[#E5E7EB]"
            >
              Add to order
            </Button>
            <Button
              type="button"
              onClick={buyNow}
              disabled={!canBuy}
              className="h-10 flex-1 rounded-full px-3 text-[14px] font-bold"
            >
              Buy it now
            </Button>
          </div>
        </footer>
      )}
    </>
  )
}
