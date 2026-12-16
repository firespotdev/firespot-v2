import type { Product } from '@/services/products/productsApi'
import type { CheckoutLine, DraftLine } from '@/services/orders'

export interface PickedVariant {
  label: string
  price: number
  values: Array<{ valueId: string }>
}

export const lineKey = (line: Pick<DraftLine, 'productId' | 'valueIds'>) =>
  `${line.productId}:${line.valueIds.join(',')}`

/** Adds a product (and variant) to the order, or adds to its quantity. */
export function addLine(
  lines: DraftLine[],
  product: Product,
  variant: PickedVariant | undefined,
  quantity: number,
): DraftLine[] {
  const added: DraftLine = {
    productId: product._id,
    valueIds: variant?.values.map((value) => value.valueId) ?? [],
    variantLabel: variant?.label,
    name: product.name,
    imageUrl: product.imageUrl,
    quantity,
    unitPrice: variant?.price ?? product.price,
  }
  const key = lineKey(added)
  return lines.some((line) => lineKey(line) === key)
    ? lines.map((line) =>
        lineKey(line) === key
          ? { ...line, quantity: line.quantity + quantity }
          : line,
      )
    : [...lines, added]
}

/** Changes a line's quantity; at zero the line goes. */
export const changeLine = (lines: DraftLine[], key: string, delta: number) =>
  lines
    .map((line) =>
      lineKey(line) === key ? { ...line, quantity: line.quantity + delta } : line,
    )
    .filter((line) => line.quantity > 0)

export const quantityOf = (lines: DraftLine[], productId: string) =>
  lines
    .filter((line) => line.productId === productId)
    .reduce((sum, line) => sum + line.quantity, 0)

export const subtotalOf = (lines: DraftLine[]) =>
  lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)

export const toCheckoutLines = (lines: DraftLine[]): CheckoutLine[] =>
  lines.map((line) => ({
    productId: line.productId,
    quantity: line.quantity,
    valueIds: line.valueIds,
  }))

/**
 * The most one order can take: an order is filled from one location, so it's
 * the best stock at any one. No stock count means none to sell.
 */
export const availableOf = (product: Pick<Product, 'stock'>) =>
  Math.max(0, ...(product.stock ?? []).map((entry) => entry.quantity))
