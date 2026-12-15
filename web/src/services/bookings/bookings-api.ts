import { apiClient, publicApiClient } from '@/lib/utils/axios'

export interface BookableService {
  id: string
  name: string
  description?: string
  imageUrl?: string
  price: number
  compareAtPrice: number | null
  categoryId: string | null
  durationMinutes: number
  gapMinutes: number
  depositAmount: number | null
}

export interface DepositRule {
  amount: number
  depositType: 'FIXED' | 'PERCENTAGE'
}

export interface ServiceCatalogue {
  takesBookings: boolean
  canPickStaff?: boolean
  deposit?: DepositRule
  categories: Array<{ id: string; name: string }>
  services: BookableService[]
}

export interface BookingPerson {
  key: string
  name: string
  role?: string
  nextFree: string | null
}

export interface BookingPeople {
  anyone: string | null
  staff: BookingPerson[]
}

export interface BookingSlots {
  date: string
  timeZone: string
  slots: string[]
}

export type BookingStatus = 'held' | 'expired' | 'requested' | 'confirmed'

export interface Booking {
  id: string
  number: string | null
  status: BookingStatus
  failureReason?: string
  merchant: {
    id: string
    name?: string
    slug?: string
    imageUrl?: string
    paystackChannels?: string[]
  }
  services: Array<{
    id: string
    name: string
    imageUrl?: string
    price: number
    durationMinutes: number
  }>
  staffName: string | null
  startsAt: string
  endsAt: string
  total: number
  deposit: number
  balance: number
  holdExpiresAt?: string
  respondBy?: string
  depositPaidAt?: string
  requestedAt?: string
  confirmedAt?: string
  createdAt: string
}

export type PayBookingResult =
  | { status: 'redirect'; authorizationUrl: string }
  | { status: 'paid' }

const ids = (serviceIds: string[]) => serviceIds.join(',')

export const BookingsApi = {
  catalogue: async (merchantId: string) =>
    (
      await publicApiClient.get<ServiceCatalogue>(
        `/public/bookings/${merchantId}/services`,
      )
    ).data,
  service: async (merchantId: string, serviceId: string) =>
    (
      await publicApiClient.get<BookableService>(
        `/public/bookings/${merchantId}/services/${serviceId}`,
      )
    ).data,
  people: async (merchantId: string, serviceIds: string[]) =>
    (
      await publicApiClient.get<BookingPeople>(
        `/public/bookings/${merchantId}/people`,
        { params: { serviceIds: ids(serviceIds) } },
      )
    ).data,
  slots: async (
    merchantId: string,
    serviceIds: string[],
    date: string,
    staff?: string,
  ) =>
    (
      await publicApiClient.get<BookingSlots>(
        `/public/bookings/${merchantId}/slots`,
        { params: { serviceIds: ids(serviceIds), date, staff } },
      )
    ).data,
  create: async (input: {
    merchantId: string
    serviceIds: string[]
    startsAt: string
    staff?: string
  }) => (await apiClient.post<Booking>('/bookings', input)).data,
  get: async (id: string) =>
    (await apiClient.get<Booking>(`/bookings/${id}`)).data,
  list: async () =>
    (await apiClient.get<{ bookings: Booking[] }>('/bookings')).data,
  pay: async (id: string, channel?: string) =>
    (
      await apiClient.post<PayBookingResult>(`/bookings/${id}/pay`, {
        channel,
      })
    ).data,
}
