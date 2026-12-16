'use client'

import { useQuery } from '@tanstack/react-query'
import { publicApiClient } from '@/lib/utils/axios'
import type {
  DiscoveredMerchant,
  DiscoveredProduct,
  DiscoveryParams,
  DiscoveryResponse,
  PlaceTypesResponse,
} from './interface'

export const DiscoveryApi = {
  getMerchants: async (
    params?: DiscoveryParams,
  ): Promise<DiscoveryResponse<DiscoveredMerchant>> => {
    const { data } = await publicApiClient.get('/public/merchants', { params })
    return data
  },

  getProducts: async (
    params?: DiscoveryParams,
  ): Promise<DiscoveryResponse<DiscoveredProduct>> => {
    const { data } = await publicApiClient.get('/public/products', { params })
    return data
  },

  /** Live shops counted per place type, grouped for the Explore page. */
  getPlaceTypes: async (): Promise<PlaceTypesResponse> => {
    const { data } = await publicApiClient.get<PlaceTypesResponse>(
      '/public/merchants/place-types',
    )
    return data
  },
}

export const usePlaceTypes = () =>
  useQuery({
    queryKey: ['public-discovery', 'place-types'],
    queryFn: DiscoveryApi.getPlaceTypes,
  })

export const useDiscoverMerchants = (
  params?: DiscoveryParams,
  enabled = true,
) =>
  useQuery({
    queryKey: ['public-discovery', 'merchants', params],
    queryFn: () => DiscoveryApi.getMerchants(params),
    enabled,
  })

export const useDiscoverProducts = (
  params?: DiscoveryParams,
  enabled = true,
) =>
  useQuery({
    queryKey: ['public-discovery', 'products', params],
    queryFn: () => DiscoveryApi.getProducts(params),
    enabled,
  })
