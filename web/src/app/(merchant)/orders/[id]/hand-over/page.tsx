'use client'

import { Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { codeFromLink } from '@/components/orders/shop/handover/handover-code'
import { HandOverFromLink } from '@/components/orders/shop/handover/hand-over-from-link'
import { HandOverScanner } from '@/components/orders/shop/handover/hand-over-scanner'

function HandOver() {
  const { id } = useParams<{ id: string }>()
  const code = codeFromLink(useSearchParams().get('code'))
  return code ? <HandOverFromLink id={id} code={code} /> : <HandOverScanner id={id} />
}

/**
 * Scan the customer's QR here, or arrive from it: a phone camera opens the
 * QR's link on this page with ?code=, and the shop confirms the handover.
 */
export default function HandOverPage() {
  return (
    <Suspense>
      <HandOver />
    </Suspense>
  )
}
