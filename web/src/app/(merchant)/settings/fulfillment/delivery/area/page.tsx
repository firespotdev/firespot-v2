import { Suspense } from 'react'
import { DeliveryAreaScreen } from '@/components/orders/setup/delivery-area-screen'

export default function DeliveryAreaPage() {
  return (
    <Suspense>
      <DeliveryAreaScreen />
    </Suspense>
  )
}
