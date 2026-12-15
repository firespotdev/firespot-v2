'use client'

import { Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { CheckInScanner } from '@/components/bookings/shop/check-in/check-in-scanner'
import { codeFromLink } from '@/components/orders/shop/handover/handover-code'

function CheckIn() {
  const { id } = useParams<{ id: string }>()
  const code = codeFromLink(useSearchParams().get('code'))
  return <CheckInScanner id={id} code={code} />
}

/**
 * Scan the customer's arrival QR here, or arrive from it: a phone camera
 * opens the QR's link on this page with ?code=, and the shop checks them in.
 */
export default function CheckInPage() {
  return (
    <Suspense>
      <CheckIn />
    </Suspense>
  )
}
