import { useMutation, useQuery } from '@tanstack/react-query'
import { BookingsApi } from './bookings-api'

export const bookingKey = (id?: string) => ['booking', id]

export const useServiceCatalogue = (merchantId?: string) =>
  useQuery({
    queryKey: ['booking-services', merchantId],
    queryFn: () => BookingsApi.catalogue(merchantId ?? ''),
    enabled: Boolean(merchantId),
  })

export const useBookableService = (merchantId?: string, serviceId?: string) =>
  useQuery({
    queryKey: ['booking-service', merchantId, serviceId],
    queryFn: () => BookingsApi.service(merchantId ?? '', serviceId ?? ''),
    enabled: Boolean(merchantId && serviceId),
    retry: false,
  })

export const useBookingPeople = (
  merchantId: string,
  serviceIds: string[],
  enabled = true,
) =>
  useQuery({
    queryKey: ['booking-people', merchantId, serviceIds],
    queryFn: () => BookingsApi.people(merchantId, serviceIds),
    enabled: enabled && Boolean(merchantId) && serviceIds.length > 0,
  })

export const useBookingSlots = (
  merchantId: string,
  serviceIds: string[],
  date: string,
  staff?: string,
) =>
  useQuery({
    queryKey: ['booking-slots', merchantId, serviceIds, date, staff],
    queryFn: () => BookingsApi.slots(merchantId, serviceIds, date, staff),
    enabled: Boolean(merchantId) && serviceIds.length > 0 && Boolean(date),
  })

export const useBooking = (id?: string, poll = false) =>
  useQuery({
    queryKey: bookingKey(id),
    queryFn: () => BookingsApi.get(id ?? ''),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: (query) =>
      poll &&
      query.state.data?.status === 'held' &&
      !query.state.data.failureReason
        ? 2500
        : false,
  })

export const useMyBookings = (enabled = true) =>
  useQuery({
    queryKey: ['my-bookings'],
    queryFn: BookingsApi.list,
    enabled,
  })

export const useCreateBooking = () =>
  useMutation({ mutationFn: BookingsApi.create })

export const usePayBooking = () =>
  useMutation({
    mutationFn: (input: { id: string; channel?: string }) =>
      BookingsApi.pay(input.id, input.channel),
  })
