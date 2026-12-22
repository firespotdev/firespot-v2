import type { CartItem } from '@/components/sales/types'
import { toPurchaseVariant } from '@/hooks/use-add-to-purchase'
import type { CheckoutChoices, OrderLineView } from '@/services/orders'
import type { Product, ProductVariant } from '@/services/products/productsApi'

export interface Reorder {
  items: CartItem[]
  /** Names of items the shop no longer sells as they were ordered. */
  leftOut: string[]
}

const hasOptions = (product: Product) =>
  product.options.length > 0 && product.variants.length > 0

const variantFor = (product: Product, valueIds: string[]) =>
  product.variants.find(
    (variant) =>
      variant.optionValueIds.length === valueIds.length &&
      variant.optionValueIds.every((id) => valueIds.includes(id)),
  )

function toCartItem(product: Product, variant: ProductVariant | undefined, quantity: number): CartItem {
  const chosen = variant && toPurchaseVariant(product, variant)
  return {
    // The same id the cart gives an item added from the shop's page.
    id: `${product._id}-${chosen?.values.map((value) => value.valueId).join('-') ?? ''}`,
    name: product.name,
    description: product.description,
    imageUrl: product.imageUrl,
    price: chosen?.price ?? product.price,
    quantity,
    selectedVariant: chosen && { label: chosen.label, values: chosen.values },
  }
}

/** A past order's items as the shop sells them today, at today's prices. */
export function reorder(lines: OrderLineView[], products: Product[]): Reorder {
  return lines.reduce<Reorder>(
    (result, line) => {
      const valueIds = line.valueIds ?? []
      const product = products.find((entry) => entry._id === line.productId)
      const variant = product && variantFor(product, valueIds)
      const sold = product && (hasOptions(product) ? Boolean(variant) : valueIds.length === 0)
      return product && sold
        ? { ...result, items: [...result.items, toCartItem(product, variant, line.quantity)] }
        : { ...result, leftOut: [...result.leftOut, line.name] }
    },
    { items: [], leftOut: [] },
  )
}

/** Names of items that neither delivery nor any pickup spot has enough of. */
export function shortEverywhere(choices: Pick<CheckoutChoices, 'delivery' | 'pickup'>): string[] {
  const options = [
    ...(choices.delivery ? [choices.delivery.missing] : []),
    ...choices.pickup.map((spot) => spot.missing),
  ]
  const [first = [], ...rest] = options
  return first.filter((name) => rest.every((missing) => missing.includes(name)))
}
