import { NeedsYouRow } from './needs-you-row'
import { formatCurrency } from '@/lib/utils'
import type { CustomerAction } from '@/services/customer-actions'

const titleFor = (action: CustomerAction) => {
  if (action.type === 'resume_checkout') return 'Finish your order'
  if (action.type === 'complete_payment') return 'Complete payment'
  return 'Rate your experience'
}

const subtitleFor = (action: CustomerAction) => {
  if (action.type === 'leave_feedback') {
    return `Leave feedback for ${action.merchant.businessName}`
  }
  const count = action.itemCount || 0
  const details = [
    count > 0 ? `${count} item${count === 1 ? '' : 's'}` : null,
    action.amount ? `NGN ${formatCurrency(action.amount)}` : null,
  ].filter(Boolean)
  return details.length
    ? `${action.merchant.businessName} · ${details.join(' · ')}`
    : action.merchant.businessName
}

const hrefFor = (action: CustomerAction) => {
  const base = `/pay/${encodeURIComponent(action.serialNumber)}`
  return action.type === 'resume_checkout'
    ? base
    : `${base}?saleId=${encodeURIComponent(action.saleId)}`
}

export function CustomerActionRows({
  actions,
  onNavigate,
}: {
  actions: CustomerAction[]
  onNavigate?: () => void
}) {
  return (
    <div className="space-y-2">
      {actions.map((action) => (
        <NeedsYouRow
          key={action.id}
          href={hrefFor(action)}
          ownerId={action.merchant.id}
          onNavigate={onNavigate}
          imageUrl={action.merchant.businessImageUrl}
          imageAlt={action.merchant.businessName}
          title={titleFor(action)}
          line={subtitleFor(action)}
        />
      ))}
    </div>
  )
}
