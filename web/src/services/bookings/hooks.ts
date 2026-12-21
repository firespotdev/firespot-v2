import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import {
  BookingsApi,
  ShopBookingsApi,
  type Booking,
  type CheckInProof,
  type DeclineReason,
  type QuoteLine,
  type ShopBooking,
  type ShopCancelReason,
  type ShopBookingTab,
} from './bookings-api'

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
  quote = false,
) =>
  useQuery({
    queryKey: ['booking-slots', merchantId, serviceIds, date, staff, quote],
    queryFn: () =>
      BookingsApi.slots(merchantId, serviceIds, date, staff, quote),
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

export const useAnswerBookingTime = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; accept: boolean; startsAt?: string }) =>
      BookingsApi.answer(input.id, input.accept, input.startsAt),
    onSuccess: (booking: Booking) => {
      client.setQueryData(bookingKey(booking.id), booking)
      void client.invalidateQueries({ queryKey: ['my-bookings'] })
    },
  })
}

/** Free times on a day for the customer's booking the shop moved. */
export const useMovedBookingSlots = (id: string, date: string, enabled = true) =>
  useQuery({
    queryKey: ['my-booking-slots', id, date],
    queryFn: () => BookingsApi.timesFor(id, date),
    enabled: enabled && Boolean(id && date),
  })

// ---- shop ----------------------------------------------------------------

export const shopBookingKey = (id?: string) => ['shop-booking', id]

export const useShopBookings = (tab: ShopBookingTab, enabled = true) =>
  useQuery({
    queryKey: ['shop-bookings', tab],
    queryFn: () => ShopBookingsApi.list(tab),
    enabled,
  })

/** One booking for the shop. `pollMs` keeps checking while a screen waits. */
/** Customers / Details / Bookings: one customer's bookings with the shop. */
export const useCustomerBookings = (recordId?: string) =>
  useQuery({
    queryKey: ['shop-bookings', 'customer', recordId],
    queryFn: () => ShopBookingsApi.forCustomer(recordId!),
    enabled: Boolean(recordId),
  })

export const useShopBooking = (id?: string, pollMs?: number) =>
  useQuery({
    queryKey: shopBookingKey(id),
    queryFn: () => ShopBookingsApi.get(id ?? ''),
    enabled: Boolean(id),
    retry: false,
    refetchInterval: pollMs,
  })

export const useShopBookingSlots = (id: string, date: string, enabled = true) =>
  useQuery({
    queryKey: ['shop-booking-slots', id, date],
    queryFn: () => ShopBookingsApi.slots(id, date),
    enabled: enabled && Boolean(id && date),
  })

/** After an answer: the booking shows its new state and the lists refresh. */
const settled = (client: QueryClient) => (booking: ShopBooking) => {
  client.setQueryData(shopBookingKey(booking.id), booking)
  // The answer leaves out the customer's counts; the full booking has them.
  void client.invalidateQueries({ queryKey: shopBookingKey(booking.id) })
  void client.invalidateQueries({ queryKey: ['shop-bookings'] })
  void client.invalidateQueries({ queryKey: ['shop-calendar'] })
}

export const useAcceptBooking = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ShopBookingsApi.accept,
    onSuccess: settled(client),
  })
}

export const useDeclineBooking = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; reason: DeclineReason; note?: string }) =>
      ShopBookingsApi.decline(input.id, input.reason, input.note),
    onSuccess: settled(client),
  })
}

export const useSuggestBookingTime = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; startsAt: string }) =>
      ShopBookingsApi.suggest(input.id, input.startsAt),
    onSuccess: settled(client),
  })
}

/** Quotes / Send quote: the shop prices a quote request. */
export const useSendQuote = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; lines: QuoteLine[] }) =>
      ShopBookingsApi.sendQuote(input.id, input.lines),
    onSuccess: settled(client),
  })
}

/** Quotes / Ask: the customer asks a shop for a price. */
export const useAskQuote = () =>
  useMutation({ mutationFn: BookingsApi.askQuote })

export const useUploadQuotePhoto = () =>
  useMutation({ mutationFn: BookingsApi.uploadQuotePhoto })

/** The shop's actions on the day: check in, +30 min, no-show, collect. */
export const useShopBookingDay = () => {
  const client = useQueryClient()
  const onSuccess = settled(client)
  return {
    checkIn: useMutation({
      mutationFn: (input: {
        id: string
        proof: CheckInProof
        attendeeKey?: string
      }) => ShopBookingsApi.checkIn(input.id, input.proof, input.attendeeKey),
      onSuccess,
    }),
    extend: useMutation({ mutationFn: ShopBookingsApi.extend, onSuccess }),
    noShow: useMutation({ mutationFn: ShopBookingsApi.noShow, onSuccess }),
    collect: useMutation({
      mutationFn: (input: { id: string; amount: number }) =>
        ShopBookingsApi.collect(input.id, input.amount),
      onSuccess,
    }),
    recordCash: useMutation({ mutationFn: ShopBookingsApi.recordCash, onSuccess }),
  }
}

export const usePayBookingBalance = () =>
  useMutation({
    mutationFn: (input: { id: string; channel?: string }) =>
      BookingsApi.payBalance(input.id, input.channel),
  })

/** Calendar / Day: the shop's bookings on one date. */
export const useCalendarDay = (date: string) =>
  useQuery({
    queryKey: ['shop-calendar', 'day', date],
    queryFn: () => ShopBookingsApi.calendarDay(date),
  })

/** Pick a date: how busy each day of a month is. */
export const useCalendarMonth = (month: string) =>
  useQuery({
    queryKey: ['shop-calendar', 'month', month],
    queryFn: () => ShopBookingsApi.calendarMonth(month),
  })

/** Block time, then refresh the calendar and the free times. */
export const useBlockTime = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ShopBookingsApi.blockTime,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['shop-calendar'] })
      void client.invalidateQueries({ queryKey: ['shop-booking-slots'] })
    },
  })
}

/** The shop books a customer in, then the lists and free times refresh. */
export const useCreateShopBooking = () => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ShopBookingsApi.create,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['shop-bookings'] })
      void client.invalidateQueries({ queryKey: ['shop-calendar'] })
      void client.invalidateQueries({ queryKey: ['booking-slots'] })
    },
  })
}

/** The shop's changes to a booking: cancel, refund, answer a move, reassign. */
export const useShopBookingChanges = () => {
  const client = useQueryClient()
  const onSuccess = settled(client)
  return {
    cancel: useMutation({
      mutationFn: (input: { id: string; reason: ShopCancelReason }) =>
        ShopBookingsApi.cancel(input.id, input.reason),
      onSuccess,
    }),
    refund: useMutation({
      mutationFn: (input: { id: string; amount: number }) =>
        ShopBookingsApi.refundDeposit(input.id, input.amount),
      onSuccess,
    }),
    answerTimeChange: useMutation({
      mutationFn: (input: { id: string; accept: boolean }) =>
        ShopBookingsApi.answerTimeChange(input.id, input.accept),
      onSuccess,
    }),
    reassign: useMutation({
      mutationFn: (input: { id: string; attendeeKey: string }) =>
        ShopBookingsApi.reassign(input.id, input.attendeeKey),
      onSuccess,
    }),
  }
}

/** The customer's changes to a confirmed booking: cancel or move it. */
export const useMyBookingChanges = () => {
  const client = useQueryClient()
  const onSuccess = (booking: Booking) => {
    client.setQueryData(bookingKey(booking.id), booking)
    void client.invalidateQueries({ queryKey: ['my-bookings'] })
  }
  return {
    cancel: useMutation({ mutationFn: BookingsApi.cancel, onSuccess }),
    changeTime: useMutation({
      mutationFn: (input: { id: string; startsAt: string }) =>
        BookingsApi.changeTime(input.id, input.startsAt),
      onSuccess,
    }),
  }
}
