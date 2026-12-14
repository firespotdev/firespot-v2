'use client'

import { ProductForm } from '@/components/products'
import type { Product } from '@/services/products/productsApi'

interface AddProductDrawerProps {
  initialCategoryId?: string
  product?: Product
  /** Adds a bookable service instead of an item. */
  kind?: 'SERVICE'
  closeDrawer: () => void
}

export function AddProductDrawer({
  initialCategoryId,
  product,
  kind,
  closeDrawer,
}: AddProductDrawerProps) {
  return (
    <ProductForm
      product={product}
      initialCategoryId={initialCategoryId}
      kind={kind}
      onBack={closeDrawer}
      onSaved={closeDrawer}
    />
  )
}
