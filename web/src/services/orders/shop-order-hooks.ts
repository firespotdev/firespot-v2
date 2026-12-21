'use client'

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type { DeliveryRider, MyOrder, OrderTab, ShopOrder } from './order-types'
import { MyOrdersApi, ShopOrdersApi } from './shop-orders-api'

export const shopOrdersKey = ['orders', 'shop'] as const
export const shopOrderKey = (id?: string) => ['orders', 'shop', 'detail', id]
export const ridersKey = ['orders', 'riders']
export const myOrdersKey = ['orders', 'mine'] as const
export const myOrderKey = (id?: string) => ['orders', 'mine', id]

/** A missing or someone else's order won't appear on a retry. */
const retryUnlessGone = (count: number, error: unknown) => {
  const status = (error as { response?: { status?: number } }).response?.status
  return status !== 404 && status !== 403 && count < 2
}

export const useShopOrders = (tab: OrderTab, q?: string) =>
  useQuery({
    queryKey: [...shopOrdersKey, 'list', tab, q ?? ''],
    queryFn: () => ShopOrdersApi.list(tab, q),
    placeholderData: keepPreviousData,
  })

export const useShopOrder = (id?: string) =>
  useQuery({
    queryKey: shopOrderKey(id),
    queryFn: () => ShopOrdersApi.get(id ?? ''),
    enabled: Boolean(id),
    retry: retryUnlessGone,
    // While the rider's link is on its way, so the shop sees it arrive or not.
    refetchInterval: (query) => {
      const order = query.state.data
      const sms = order?.riderLink?.sms
      return order?.status === 'on_the_way' && (sms === 'sending' || sms === 'unconfirmed')
        ? 15_000
        : false
    },
  })

/**
 * Runs one action on an order, then puts the fresh order in the cache and
 * refreshes the lists, whose tabs and counts move with it.
 */
export const useShopOrderAction = <TInput>(
  action: (input: TInput) => Promise<ShopOrder>,
) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSuccess: (order) => {
      queryClient.setQueryData(shopOrderKey(order.id), order)
      void queryClient.invalidateQueries({
        queryKey: [...shopOrdersKey, 'list'],
      })
    },
  })
}

export const useDeliveryRiders = () =>
  useQuery({ queryKey: ridersKey, queryFn: () => ShopOrdersApi.riders() })

export const useAddDeliveryRider = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ShopOrdersApi.addRider,
    onSuccess: (rider) =>
      queryClient.setQueryData<DeliveryRider[]>(ridersKey, (riders = []) => [
        rider,
        ...riders.filter((r) => r.id !== rider.id),
      ]),
  })
}

export const useMyOrders = () =>
  useQuery({ queryKey: myOrdersKey, queryFn: () => MyOrdersApi.list() })

/** Polls while the order is moving, so the PIN shows when it's due. */
export const useMyOrder = (id?: string) =>
  useQuery({
    queryKey: myOrderKey(id),
    queryFn: () => MyOrdersApi.get(id ?? ''),
    enabled: Boolean(id),
    retry: retryUnlessGone,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status && !['completed', 'cancelled'].includes(status)
        ? 15_000
        : false
    },
  })

/** Runs one of the customer's actions, then refreshes the order and the list. */
export const useMyOrderAction = <TInput>(
  action: (input: TInput) => Promise<MyOrder>,
) => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: action,
    onSuccess: (order) => {
      queryClient.setQueryData(myOrderKey(order.id), order)
      void queryClient.invalidateQueries({ queryKey: myOrdersKey })
    },
  })
}
