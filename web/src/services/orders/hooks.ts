'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { OrdersApi, type OrderSettings } from './orders-api'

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
