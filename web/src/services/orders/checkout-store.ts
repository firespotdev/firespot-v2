import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { CheckoutFulfilment } from './checkout-api'

const MAX_RECENT_ADDRESSES = 5

interface CheckoutFulfilmentState {
  /** The shop the chosen delivery or pickup belongs to. */
  merchantId: string
  fulfilment: CheckoutFulfilment | null
  recentAddresses: string[]
  choose: (merchantId: string, fulfilment: CheckoutFulfilment) => void
  clear: () => void
}

/**
 * The customer's delivery or pickup choice for the order being built, and
 * the addresses they delivered to before.
 */
export const useCheckoutFulfilmentStore = create<CheckoutFulfilmentState>()(
  persist(
    (set) => ({
      merchantId: '',
      fulfilment: null,
      recentAddresses: [],
      choose: (merchantId, fulfilment) =>
        set((state) => ({
          merchantId,
          fulfilment,
          recentAddresses:
            fulfilment.mode === 'delivery'
              ? [
                  fulfilment.address,
                  ...state.recentAddresses.filter(
                    (address) => address !== fulfilment.address,
                  ),
                ].slice(0, MAX_RECENT_ADDRESSES)
              : state.recentAddresses,
        })),
      clear: () => set({ merchantId: '', fulfilment: null }),
    }),
    {
      name: 'firespot:checkout-fulfilment',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ recentAddresses: state.recentAddresses }),
    },
  ),
)

/** The choice made for this shop, if any. */
export const useChosenFulfilment = (merchantId?: string) =>
  useCheckoutFulfilmentStore((state) =>
    merchantId && state.merchantId === merchantId ? state.fulfilment : null,
  )
