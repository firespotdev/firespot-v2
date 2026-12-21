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
  /** No fixed price: customers ask for a quote instead of booking. */
  quoteFirst?: boolean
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

export type BookingStatus =
  | 'held'
  | 'expired'
  | 'requested'
  | 'confirmed'
  | 'suggested'
  | 'declined'
  | 'unanswered'
  | 'in_progress'
  | 'done'
  | 'no_show'
  | 'cancelled'
  /** Asked a quote-first service for a price. */
  | 'asked'
  /** The shop sent a price; paying the deposit books it. */
  | 'quoted'

export interface QuoteLine {
  name: string
  quantity: number
  /** Naira, for one. */
  price: number
}

export interface BookingQuote {
  lines: QuoteLine[]
  total: number
  sentAt: string
  validUntil: string
}

export type ShopCancelReason =
  | 'not_available'
  | 'fully_booked'
  | 'service_dropped'
  | 'customer_asked'
  | 'other'

export type DeclineReason =
  | 'fully_booked'
  | 'staff_unavailable'
  | 'unclear'
  | 'other'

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
    /** "Lekki Phase 1" */
    area?: string
    /** Street, area and state, for the map. */
    address?: string
    /** Hours before the start a customer can cancel free; null when never. */
    freeCancelHours?: number | null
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
  requestedStartsAt: string | null
  suggestedAt: string | null
  answerBy: string | null
  declineReason: DeclineReason | null
  declineNote: string | null
  /** Who declined, or who didn't answer in time. */
  closedBy: 'shop' | 'customer' | null
  closedAt: string | null
  refund: { status: 'pending' | 'processed' | 'failed'; amount: number } | null
  paymentChannel: string | null
  /** The customer's PIN and arrival QR link, from confirmed until check-in. */
  checkIn: { pin: string; qrUrl: string } | null
  checkedInAt: string | null
  checkInMethod: 'qr' | 'pin' | 'no_pin' | null
  extendedMinutes: number
  /** Paid towards the balance on the day, and what's still to pay. */
  balancePaid: number
  balanceDue: number
  balancePayments: Array<{
    amount: number
    method: 'paystack' | 'cash'
    paidAt: string
  }>
  /** What the shop asked the customer to pay now, and where. */
  balanceRequest: { amount: number; requestedAt: string; payUrl: string } | null
  doneAt: string | null
  noShowAt: string | null
  remindedDayAt: string | null
  remindedSoonAt: string | null
  lateNoticeAt: string | null
  /** The sale a finished visit is rated against. */
  feedbackSaleId: string | null
  /** What the customer asked for, on a quote-first service. */
  ask: { note: string; photos: string[] } | null
  quote: BookingQuote | null
  cancelReason: ShopCancelReason | null
  /** The customer cancelled too late, so the shop keeps the deposit. */
  depositKept: boolean
  /** A deposit given back through its sale, after it was kept or on cancel. */
  depositRefund: {
    amount: number
    by: 'shop' | 'policy'
    status: 'pending' | 'processed' | 'failed'
    requestedAt: string
  } | null
  /** A new time the customer asked for, waiting on the shop. */
  timeChange: { startsAt: string; endsAt: string; requestedAt: string } | null
  createdAt: string
}

/** Someone who can attend a booking nobody was assigned to. */
export interface AttendeeChoice {
  key: string
  name: string
  /** "Free now until 2:00 PM" */
  line: string
}

export type CheckInProof =
  | { token: string }
  | { pin: string }
  | { withoutPin: true }

/** A booking as the shop sees it. */
export interface ShopBooking extends Booking {
  customer: {
    id: string
    name: string | null
    phone: string
    /** Other confirmed bookings this customer made with the shop. */
    bookings: number
    /** Other bookings here they didn't show up for. */
    noShows: number
    /** The shop's record of this customer, for View customer. */
    recordId?: string | null
  }
  /** What the deposit pays out to the shop after fees. */
  payout: number
  /** Other bookings at the same time, while the shop still has to answer. */
  calendar: { clashes: number } | null
  /** Who can attend, offered at check-in when nobody is assigned. */
  attendees?: AttendeeChoice[] | null
  /** "Who's doing this?": people free for the booking's time, then anyone. */
  assignees?: AttendeeChoice[] | null
}

export type ShopBookingTab = 'requests' | 'upcoming' | 'completed' | 'cancelled'

/** One row on Calendar / Day. */
export interface CalendarBooking {
  id: string
  sequence: number | null
  status: BookingStatus
  startsAt: string
  endsAt: string
  title: string
  serviceCount: number
  imageUrl: string | null
  minutes: number
  /** "Ngozi U." */
  customer: string
  staffKey: string | null
  staffName: string | null
  needsSomeone: boolean
}

export interface CalendarDay {
  date: string
  timeZone: string
  staff: Array<{ key: string; name: string }>
  bookings: CalendarBooking[]
  blocks: Array<{ id: string; startsAt: string; endsAt: string; wholeDay: boolean }>
}

export interface CalendarMonth {
  month: string
  days: Record<string, { count: number; needsSomeone: boolean }>
}

export interface BlockTimeInput {
  date: string
  from?: string
  to?: string
  wholeDay?: boolean
}

export interface AskQuoteInput {
  merchantId: string
  serviceId: string
  startsAt: string
  note: string
  photos?: string[]
}

export interface CreateShopBookingInput {
  /** The shop's customer record. */
  customerId: string
  serviceIds: string[]
  startsAt: string
}

export interface CreatedShopBooking {
  id: string
  number: string | null
  status: BookingStatus
  deposit: number
  holdExpiresAt?: string
  /** False when the text to the customer didn't go. */
  texted: boolean
}

export interface ShopBookingList {
  bookings: ShopBooking[]
  counts: Record<ShopBookingTab, number>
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
    quote = false,
  ) =>
    (
      await publicApiClient.get<BookingSlots>(
        `/public/bookings/${merchantId}/slots`,
        {
          params: {
            serviceIds: ids(serviceIds),
            date,
            staff,
            ...(quote ? { quote: 'true' } : {}),
          },
        },
      )
    ).data,
  /** Quotes / Ask: a reference photo, uploaded before the request. */
  uploadQuotePhoto: async (photo: File) => {
    const form = new FormData()
    form.append('photo', photo)
    return (
      await apiClient.post<{ url: string }>('/bookings/quotes/photos', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
    ).data
  },
  askQuote: async (input: AskQuoteInput) =>
    (
      await apiClient.post<{ id: string; number: string | null }>(
        '/bookings/quotes',
        input,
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
  answer: async (id: string, accept: boolean, startsAt?: string) =>
    (
      await apiClient.post<Booking>(`/bookings/${id}/answer`, {
        accept,
        startsAt,
      })
    ).data,
  payBalance: async (id: string, channel?: string) =>
    (
      await apiClient.post<PayBookingResult>(`/bookings/${id}/balance/pay`, {
        channel,
      })
    ).data,
  cancel: async (id: string) =>
    (await apiClient.post<Booking>(`/bookings/${id}/cancel`)).data,
  changeTime: async (id: string, startsAt: string) =>
    (await apiClient.post<Booking>(`/bookings/${id}/time`, { startsAt })).data,
  /** Free times for a booking the shop moved, its own time left out. */
  timesFor: async (id: string, date: string) =>
    (
      await apiClient.get<BookingSlots>(`/bookings/${id}/slots`, {
        params: { date },
      })
    ).data,
}

/** The shop's side of bookings. */
export const ShopBookingsApi = {
  list: async (tab: ShopBookingTab) =>
    (
      await apiClient.get<ShopBookingList>('/shop/bookings', {
        params: { tab },
      })
    ).data,
  get: async (id: string) =>
    (await apiClient.get<ShopBooking>(`/shop/bookings/${id}`)).data,
  forCustomer: async (recordId: string) =>
    (
      await apiClient.get<{ bookings: ShopBooking[] }>(
        `/shop/bookings/customer/${recordId}`,
      )
    ).data,
  slots: async (id: string, date: string) =>
    (
      await apiClient.get<BookingSlots>(`/shop/bookings/${id}/slots`, {
        params: { date },
      })
    ).data,
  accept: async (id: string) =>
    (await apiClient.post<ShopBooking>(`/shop/bookings/${id}/accept`)).data,
  decline: async (id: string, reason: DeclineReason, note?: string) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/decline`, {
        reason,
        note,
      })
    ).data,
  suggest: async (id: string, startsAt: string) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/suggest`, {
        startsAt,
      })
    ).data,
  checkIn: async (id: string, proof: CheckInProof, attendeeKey?: string) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/check-in`, {
        ...proof,
        attendeeKey,
      })
    ).data,
  extend: async (id: string) =>
    (await apiClient.post<ShopBooking>(`/shop/bookings/${id}/extend`)).data,
  noShow: async (id: string) =>
    (await apiClient.post<ShopBooking>(`/shop/bookings/${id}/no-show`)).data,
  collect: async (id: string, amount: number) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/collect`, {
        amount,
      })
    ).data,
  recordCash: async (id: string) =>
    (await apiClient.post<ShopBooking>(`/shop/bookings/${id}/collect/cash`))
      .data,
  cancel: async (id: string, reason: ShopCancelReason) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/cancel`, {
        reason,
      })
    ).data,
  refundDeposit: async (id: string, amount: number) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/refund`, {
        amount,
      })
    ).data,
  answerTimeChange: async (id: string, accept: boolean) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/time-change`, {
        accept,
      })
    ).data,
  reassign: async (id: string, attendeeKey: string) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/attendee`, {
        attendeeKey,
      })
    ).data,
  calendarDay: async (date: string) =>
    (
      await apiClient.get<CalendarDay>('/shop/bookings/calendar/day', {
        params: { date },
      })
    ).data,
  calendarMonth: async (month: string) =>
    (
      await apiClient.get<CalendarMonth>('/shop/bookings/calendar/month', {
        params: { month },
      })
    ).data,
  blockTime: async (input: BlockTimeInput) =>
    (await apiClient.post('/shop/bookings/calendar/blocks', input)).data,
  sendQuote: async (id: string, lines: QuoteLine[]) =>
    (
      await apiClient.post<ShopBooking>(`/shop/bookings/${id}/quote`, {
        lines,
      })
    ).data,
  create: async (input: CreateShopBookingInput) =>
    (await apiClient.post<CreatedShopBooking>('/shop/bookings', input)).data,
}
