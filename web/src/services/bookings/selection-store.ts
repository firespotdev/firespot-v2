import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/** A visit holds at most this many services, as the API allows. */
export const MAX_BOOKED_SERVICES = 5

interface BookingSelectionState {
  /** Picked service ids, per shop. */
  byShop: Record<string, string[]>
  toggle: (merchantId: string, serviceId: string) => void
  clear: (merchantId: string) => void
}

/** The services a customer is putting together into one booking. */
export const useBookingSelectionStore = create<BookingSelectionState>()(
  persist(
    (set) => ({
      byShop: {},
      toggle: (merchantId, serviceId) =>
        set((state) => {
          const picked = state.byShop[merchantId] ?? []
          const next = picked.includes(serviceId)
            ? picked.filter((id) => id !== serviceId)
            : [...picked, serviceId].slice(0, MAX_BOOKED_SERVICES)
          return { byShop: { ...state.byShop, [merchantId]: next } }
        }),
      clear: (merchantId) =>
        set((state) => ({
          byShop: Object.fromEntries(
            Object.entries(state.byShop).filter(([id]) => id !== merchantId),
          ),
        })),
    }),
    {
      name: 'firespot:booking-selection',
      storage: createJSONStorage(() => localStorage),
    },
  ),
)

const NONE: string[] = []

/** The services picked at one shop. */
export const useBookingSelection = (merchantId: string) =>
  useBookingSelectionStore((state) => state.byShop[merchantId] ?? NONE)
