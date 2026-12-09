import { apiClient } from '@/lib/utils/axios'

/** One area the shop delivers to with its own riders. */
export interface DeliveryArea {
  id: string
  name: string
  /** Flat fee in naira; null means the shop doesn't deliver there. */
  fee: number | null
}

/** How the shop takes remote orders. */
export interface OrderSettings {
  storePickup: boolean
  selfDelivery: boolean
  courierDelivery: boolean
  autoAccept: boolean
  confirmWithinMinutes: number
  deliveryAreas: DeliveryArea[]
}

export const OrdersApi = {
  getSettings: async (): Promise<OrderSettings> => {
    const { data } = await apiClient.get<OrderSettings>('/orders/settings')
    return data
  },

  updateSettings: async (
    payload: Partial<OrderSettings>,
  ): Promise<OrderSettings> => {
    const { data } = await apiClient.patch<OrderSettings>(
      '/orders/settings',
      payload,
    )
    return data
  },
}
