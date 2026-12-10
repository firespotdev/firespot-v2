'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { OrdersApi, type OrderSettings } from './orders-api'
import {
  CheckoutApi,
  type CheckoutFulfilment,
  type CheckoutLine,
} from './checkout-api'

export const ORDER_SETTINGS_KEY = ['orders', 'settings']

export const useOrderSettings = () =>
  useQuery({
    queryKey: ORDER_SETTINGS_KEY,
    queryFn: () => OrdersApi.getSettings(),
  })

export const useUpdateOrderSettings = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: Partial<OrderSettings>) =>
      OrdersApi.updateSettings(payload),
    onSuccess: (settings) =>
      queryClient.setQueryData(ORDER_SETTINGS_KEY, settings),
  })
}

export const checkoutChoicesKey = (merchantId?: string, lines?: CheckoutLine[] | null) => [
  'orders',
  'checkout-choices',
  merchantId,
  lines,
]

/** What this cart can be delivered with or picked up from. */
export const useCheckoutChoices = (
  merchantId?: string,
  lines?: CheckoutLine[] | null,
) =>
  useQuery({
    queryKey: checkoutChoicesKey(merchantId, lines),
    queryFn: () => CheckoutApi.choices(merchantId ?? '', lines ?? []),
    enabled: Boolean(merchantId && lines?.length),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
    retry: false,
  })

export const checkoutKey = (id?: string) => ['orders', 'checkout', id]

/** A checkout, polled while its payment is still being settled. */
export const useOrderCheckout = (id?: string, poll = false) =>
  useQuery({
    queryKey: checkoutKey(id),
    queryFn: () => CheckoutApi.get(id ?? ''),
    enabled: Boolean(id),
    refetchInterval: (query) =>
      poll && query.state.data?.status === 'pending' ? 2500 : false,
    retry: false,
  })

export const useCreateCheckout = () =>
  useMutation({
    mutationFn: (input: {
      merchantId: string
      items: CheckoutLine[]
      fulfilment: CheckoutFulfilment
      linkToken?: string
    }) =>
      CheckoutApi.create(
        input.merchantId,
        input.items,
        input.fulfilment,
        input.linkToken,
      ),
  })

export const usePayCheckout = () =>
  useMutation({
    mutationFn: (input: { id: string; cardId?: string; channel?: string }) =>
      CheckoutApi.pay(input.id, { cardId: input.cardId, channel: input.channel }),
  })
