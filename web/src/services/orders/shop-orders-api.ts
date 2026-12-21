import { apiClient } from '@/lib/utils/axios'
import type {
  DeliveryRider,
  MyOrder,
  MyOrderListItem,
  NoPinReason,
  SellerCancelReason,
  OrderTab,
  ShopOrder,
  ShopOrderList,
} from './order-types'

const post = async (path: string, body?: unknown) =>
  (await apiClient.post<ShopOrder>(path, body)).data

/** The shop's side of its orders. */
export const ShopOrdersApi = {
  list: async (tab: OrderTab, q?: string): Promise<ShopOrderList> =>
    (
      await apiClient.get<ShopOrderList>('/orders', {
        params: { tab, ...(q ? { q } : {}) },
      })
    ).data,

  get: async (id: string): Promise<ShopOrder> =>
    (await apiClient.get<ShopOrder>(`/orders/${id}`)).data,

  confirm: (id: string) => post(`/orders/${id}/confirm`),
  markReady: (id: string) => post(`/orders/${id}/ready`),
  sendOut: (id: string) => post(`/orders/${id}/send-out`),

  chooseDelivery: async (
    id: string,
    choice: { by: 'self' } | { by: 'rider'; riderId: string },
  ): Promise<ShopOrder> =>
    (await apiClient.patch<ShopOrder>(`/orders/${id}/delivery`, choice)).data,

  setTrackingNote: async (id: string, note: string): Promise<ShopOrder> =>
    (await apiClient.patch<ShopOrder>(`/orders/${id}/tracking`, { note }))
      .data,

  handOver: (id: string, proof: { token: string } | { pin: string }) =>
    post(`/orders/${id}/hand-over`, proof),

  /** The rider's handover link, made if the order doesn't have one yet. */
  riderLink: async (id: string): Promise<{ url: string; phone: string }> =>
    (await apiClient.post<{ url: string; phone: string }>(`/orders/${id}/rider-link`)).data,

  /** Texts the rider their link again. */
  resendRiderLink: (id: string) => post(`/orders/${id}/rider-link/resend`),

  handOverWithoutPin: async (
    id: string,
    details: { reason: NoPinReason; collectorName: string; photo: File },
  ): Promise<ShopOrder> => {
    const form = new FormData()
    form.append('reason', details.reason)
    form.append('collectorName', details.collectorName)
    form.append('photo', details.photo)
    return (
      await apiClient.post<ShopOrder>(
        `/orders/${id}/hand-over-without-pin`,
        form,
      )
    ).data
  },

  cancel: (id: string, reason: SellerCancelReason) =>
    post(`/orders/${id}/cancel`, { reason }),

  sendChange: (
    id: string,
    change: {
      lines: Array<{ index: number; quantity: number }>
      reason?: SellerCancelReason
    },
  ) => post(`/orders/${id}/change`, change),

  refund: (
    id: string,
    refund: {
      kind: 'full' | 'part'
      amount?: number
      reason?: string
      idempotencyKey: string
    },
  ) => post(`/orders/${id}/refund`, refund),

  /** Answer the customer's dispute with a note and an optional photo. */
  replyToDispute: async (
    id: string,
    reply: { note: string; proof?: File },
  ): Promise<ShopOrder> => {
    const form = new FormData()
    form.append('note', reply.note)
    if (reply.proof) form.append('proof', reply.proof)
    return (await apiClient.post<ShopOrder>(`/orders/${id}/dispute/reply`, form)).data
  },

  riders: async (): Promise<DeliveryRider[]> =>
    (await apiClient.get<DeliveryRider[]>('/orders/riders')).data,

  addRider: async (rider: {
    name: string
    phone: string
  }): Promise<DeliveryRider> =>
    (await apiClient.post<DeliveryRider>('/orders/riders', rider)).data,
}

/** The signed-in customer's orders. */
export const MyOrdersApi = {
  list: async (): Promise<MyOrderListItem[]> =>
    (await apiClient.get<MyOrderListItem[]>('/my-orders')).data,

  get: async (id: string): Promise<MyOrder> =>
    (await apiClient.get<MyOrder>(`/my-orders/${id}`)).data,

  cancel: async (id: string): Promise<MyOrder> =>
    (await apiClient.post<MyOrder>(`/my-orders/${id}/cancel`)).data,

  acceptChange: async (id: string): Promise<MyOrder> =>
    (await apiClient.post<MyOrder>(`/my-orders/${id}/change/accept`)).data,

  rejectChange: async (id: string): Promise<MyOrder> =>
    (await apiClient.post<MyOrder>(`/my-orders/${id}/change/reject`)).data,
}
