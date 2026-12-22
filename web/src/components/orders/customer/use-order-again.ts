import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { showNotificationToast } from '@/components/ui'
import { BusinessProfileApi } from '@/services/business-profile'
import { CheckoutApi, cartLines, type MyOrder } from '@/services/orders'
import { usePurchaseCartStore } from '@/services/pay/purchaseCartSlice'
import { ProductsApi } from '@/services/products/productsApi'
import { useSwapDrawer } from '../use-swap-drawer'
import { reorder, shortEverywhere } from './reorder'

const listed = (names: string[]) => [...new Set(names)].join(', ')

function leftOutNote(gone: string[], short: string[]): string | null {
  const notes = [
    ...(gone.length > 0 ? [`No longer sold: ${listed(gone)}.`] : []),
    ...(short.length > 0 ? [`Not enough in stock: ${listed(short)}.`] : []),
  ]
  return notes.length > 0 ? notes.join(' ') : null
}

/** Puts a past order's items back in "Your order" and opens it. */
export function useOrderAgain(order: MyOrder) {
  const queryClient = useQueryClient()
  const swapDrawer = useSwapDrawer()
  const [loading, setLoading] = useState(false)

  const orderAgain = async () => {
    if (loading) return
    setLoading(true)
    try {
      // Always read fresh, so the items and prices are today's.
      const [shop, catalogue] = await Promise.all([
        BusinessProfileApi.getProfile(order.shop.id),
        queryClient.fetchQuery({
          queryKey: ['public-catalogue', order.shop.id],
          queryFn: () => ProductsApi.getPublicCatalogue(order.shop.id),
          staleTime: 0,
        }),
      ])
      const { items: sold, leftOut } = reorder(order.items, catalogue.products)
      const lines = cartLines(sold)
      const short = lines ? shortEverywhere(await CheckoutApi.choices(order.shop.id, lines)) : []
      const items = sold.filter((item) => !short.includes(item.name))
      if (items.length === 0) {
        showNotificationToast({ message: 'These items aren’t available right now.' })
        return
      }
      if (!shop.serialNumber) {
        showNotificationToast({ message: 'This shop isn’t taking orders right now.' })
        return
      }
      const cart = usePurchaseCartStore.getState()
      cart.begin(shop.serialNumber)
      // Other items already picked from this shop stay in the order.
      const again = new Set(items.map((item) => item.id))
      const others = usePurchaseCartStore.getState().items.filter((item) => !again.has(item.id))
      cart.replaceItems([...others, ...items])
      swapDrawer({
        type: 'order-summary',
        direction: 'bottom',
        props: { merchantId: order.shop.id, serialNumber: shop.serialNumber },
      })
      const note = leftOutNote(leftOut, short)
      if (note) showNotificationToast({ message: note })
    } catch {
      showNotificationToast({ message: 'Couldn’t load these items. Try again.' })
    } finally {
      setLoading(false)
    }
  }

  return { orderAgain, loading }
}
