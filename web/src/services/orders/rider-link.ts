import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/utils/axios'

export type RiderLinkState = 'delivery' | 'handed_over' | 'ended'

export interface RiderShop {
  name?: string
  phone?: string
  imageUrl?: string
}

/** What a rider sees on their handover link. Never prices. */
export interface RiderView {
  state: RiderLinkState
  number: string
  shop: RiderShop
  orderId?: string
  itemCount?: number
  imageUrl?: string
  address?: string
  customer?: { name?: string; phone?: string }
  handover?: { at: string; method: 'qr' | 'pin' }
}

export type HandoverProof = { token: string } | { pin: string }

export const RiderLinkApi = {
  view: async (token: string): Promise<RiderView> =>
    (await apiClient.get<RiderView>(`/public/rider-links/${encodeURIComponent(token)}`)).data,
  handOver: async (token: string, proof: HandoverProof): Promise<RiderView> =>
    (
      await apiClient.post<RiderView>(
        `/public/rider-links/${encodeURIComponent(token)}/hand-over`,
        proof,
      )
    ).data,
}

const riderLinkKey = (token: string) => ['rider-link', token] as const

export const useRiderLink = (token: string) =>
  useQuery({
    queryKey: riderLinkKey(token),
    queryFn: () => RiderLinkApi.view(token),
    retry: (count, error) =>
      (error as { response?: { status?: number } }).response?.status !== 404 && count < 2,
  })

/** Hands the order over from the link, then shows the confirmation. */
export function useRiderHandOver(token: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (proof: HandoverProof) => RiderLinkApi.handOver(token, proof),
    onSuccess: (view) => client.setQueryData(riderLinkKey(token), view),
  })
}
