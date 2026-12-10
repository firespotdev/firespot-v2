import { apiClient, publicApiClient } from '@/lib/utils/axios'
import type { CartItem } from '@/components/sales/types'

export interface CheckoutLine {
  productId: string
  quantity: number
  valueIds?: string[]
}

export interface CheckoutSpot {
  id: string
  name: string
  address?: string
}

export interface CheckoutPickupChoice {
  spotId: string
  name: string
  address?: string
  /** Names of items this location doesn't have enough of. */
  missing: string[]
}

export interface CheckoutChoices {
  merchantName: string
  takesOrders: boolean
  canPayOnline: boolean
  vatRate: number
  shoppingSpot: CheckoutSpot | null
  delivery: {
    areas: Array<{ id: string; name: string; fee: number }>
    missing: string[]
  } | null
  pickup: CheckoutPickupChoice[]
}

export type CheckoutFulfilment =
  | {
      mode: 'delivery'
      areaId: string
      areaName: string
      fee: number
      address: string
    }
  | { mode: 'pickup'; spotId: string; spotName: string }

export type CheckoutStatus = 'pending' | 'paid' | 'failed' | 'expired'

export interface OrderCheckout {
  id: string
  status: CheckoutStatus
  failureReason?: string
  merchant: {
    id: string
    name: string
    slug?: string
    imageUrl?: string
    acceptsSavedCards: boolean
    /** The Paystack channels this shop has turned on. */
    paystackChannels: string[]
  }
  items: Array<{
    productId: string
    name: string
    imageUrl?: string
    variantLabel?: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }>
  itemCount: number
  fulfilment: {
    mode: 'delivery' | 'pickup'
    areaName?: string
    address?: string
    spotName?: string
    spotAddress?: string
  }
  subtotal: number
  vatRate: number
  vat: number
  deliveryFee: number
  total: number
  createdAt: string
  expiresAt: string
  order: { id: string; number: string; status: string } | null
}

export type PayCheckoutResult =
  | { status: 'redirect'; authorizationUrl: string }
  | { status: 'paid'; orderId?: string }

const OBJECT_ID = /^[a-f0-9]{24}$/i

/**
 * Cart rows as order lines. Null when something in the cart isn't a product
 * (a typed amount), since only products can be ordered.
 */
export function cartLines(items: CartItem[]): CheckoutLine[] | null {
  const lines = items.map((item) => {
    const productId = item.id.slice(0, 24)
    const valueIds = (item.selectedVariant?.values ?? [])
      .map((value) => value.valueId)
      .filter((id): id is string => Boolean(id))
    return { productId, quantity: item.quantity, valueIds }
  })
  return lines.length > 0 && lines.every((line) => OBJECT_ID.test(line.productId))
    ? lines
    : null
}

const fulfilmentPayload = (fulfilment: CheckoutFulfilment) =>
  fulfilment.mode === 'delivery'
    ? {
        mode: 'delivery' as const,
        areaId: fulfilment.areaId,
        address: fulfilment.address,
      }
    : { mode: 'pickup' as const, spotId: fulfilment.spotId }

export const CheckoutApi = {
  choices: async (
    merchantId: string,
    items: CheckoutLine[],
  ): Promise<CheckoutChoices> => {
    const { data } = await publicApiClient.post<CheckoutChoices>(
      '/public/orders/checkout-choices',
      { merchantId, items },
    )
    return data
  },

  /** With a link token, the seller's order behind the link is what's priced. */
  create: async (
    merchantId: string,
    items: CheckoutLine[],
    fulfilment: CheckoutFulfilment,
    linkToken?: string,
  ): Promise<OrderCheckout> => {
    const { data } = await apiClient.post<OrderCheckout>('/orders/checkout', {
      merchantId,
      items,
      fulfilment: fulfilmentPayload(fulfilment),
      ...(linkToken ? { linkToken } : {}),
    })
    return data
  },

  get: async (id: string): Promise<OrderCheckout> => {
    const { data } = await apiClient.get<OrderCheckout>(
      `/orders/checkout/${encodeURIComponent(id)}`,
    )
    return data
  },

  /** A saved card charges at once; a channel opens Paystack on it. */
  pay: async (
    id: string,
    how: { cardId?: string; channel?: string } = {},
  ): Promise<PayCheckoutResult> => {
    const { data } = await apiClient.post<PayCheckoutResult>(
      `/orders/checkout/${encodeURIComponent(id)}/pay`,
      how.cardId ? { cardId: how.cardId } : how.channel ? { channel: how.channel } : {},
    )
    return data
  },
}
