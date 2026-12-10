import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient, publicApiClient } from '@/lib/utils/axios'
import type { CheckoutFulfilment, CheckoutLine } from './checkout-api'
import type { PayLinkInfo } from './order-types'
import { shopOrdersKey } from './shop-order-hooks'

/** A line on an order the seller is building, before it's sent. */
export interface DraftLine {
  productId: string
  valueIds: string[]
  variantLabel?: string
  name: string
  imageUrl?: string
  quantity: number
  unitPrice: number
}

export interface DraftInput {
  customerName?: string
  customerPhone: string
  items: CheckoutLine[]
  /** Leave out to let the customer choose on the link. */
  fulfilment?: CheckoutFulfilment
}

/** What the server sends back once the link is made. */
export interface SentDraft {
  id: string
  /** #001 */
  number: string
  total: number
  expiresAt: string
  url: string
}

/** An unpaid order as the seller left it, to change and resend. */
export interface DraftOrder {
  id: string
  customerName?: string
  customerPhone: string
  items: Array<DraftLine & { lineTotal: number }>
  fulfilment: {
    mode: 'delivery' | 'pickup'
    areaId?: string
    areaName?: string
    address?: string
    fee: number
    spotId: string
    spotName?: string
  } | null
  payLink?: PayLinkInfo
  url?: string
}

export type PayLinkState = 'open' | 'expired' | 'closed' | 'paid'

/** What the customer sees on a payment link. */
export interface PayLinkView {
  state: PayLinkState
  number: string
  shop: { id: string; name?: string; slug?: string; imageUrl?: string }
  expiresAt?: string
  items?: Array<
    DraftLine & { productId?: string; lineTotal: number }
  >
  itemCount?: number
  /** Null when the customer chooses delivery or pickup. */
  fulfilment?: {
    mode: 'delivery' | 'pickup'
    areaId?: string
    areaName?: string
    address?: string
    spotId?: string
    spotName?: string
  } | null
  subtotal?: number
  vatRate?: number
  vat?: number
  deliveryFee?: number
  total?: number
}

const payload = (input: DraftInput) => ({
  customerName: input.customerName,
  customerPhone: input.customerPhone,
  items: input.items,
  ...(input.fulfilment
    ? {
        fulfilment:
          input.fulfilment.mode === 'delivery'
            ? {
                mode: 'delivery',
                areaId: input.fulfilment.areaId,
                address: input.fulfilment.address,
              }
            : { mode: 'pickup', spotId: input.fulfilment.spotId },
      }
    : {}),
})

export const DraftsApi = {
  create: async (input: DraftInput): Promise<SentDraft> =>
    (await apiClient.post<SentDraft>('/orders/drafts', payload(input))).data,
  update: async (id: string, input: DraftInput): Promise<SentDraft> =>
    (
      await apiClient.put<SentDraft>(
        `/orders/drafts/${encodeURIComponent(id)}`,
        payload(input),
      )
    ).data,
  get: async (id: string): Promise<DraftOrder> =>
    (await apiClient.get<DraftOrder>(`/orders/drafts/${encodeURIComponent(id)}`))
      .data,
  archive: async (id: string) =>
    (await apiClient.post(`/orders/drafts/${encodeURIComponent(id)}/archive`))
      .data,
  view: async (token: string): Promise<PayLinkView> =>
    (
      await publicApiClient.get<PayLinkView>(
        `/public/order-links/${encodeURIComponent(token)}`,
      )
    ).data,
}

const refreshLists = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({ queryKey: shopOrdersKey })

/** Sends a new order's link, or a fresh link for a draft being changed. */
export const useSendDraft = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: DraftInput }) =>
      id ? DraftsApi.update(id, input) : DraftsApi.create(input),
    onSuccess: () => refreshLists(client),
  })
}

export const useArchiveDraft = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: DraftsApi.archive,
    onSuccess: () => refreshLists(client),
  })
}

export const usePayLink = (token: string) =>
  useQuery({
    queryKey: ['pay-link', token],
    queryFn: () => DraftsApi.view(token),
    retry: false,
  })
