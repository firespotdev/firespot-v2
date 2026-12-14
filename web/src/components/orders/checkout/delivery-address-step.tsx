'use client'

import { useState, type FormEvent } from 'react'
import { History, MapPin, Search, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Input, Spinner } from '@/components/ui'
import { usePaymentAuth } from '@/hooks/use-payment-auth'
import { getCurrentBrowserLocation } from '@/lib/utils/current-location'
import { useCheckoutFulfilmentStore } from '@/services/orders'
import { useUpdateCurrentLocation } from '@/services/users/userApi'
import { ChoiceRow, PickupInsteadRow } from './fulfilment-rows'

const MAX_ADDRESS_LENGTH = 300

interface DeliveryAddressStepProps {
  onChoose: (address: string) => void
  onPickupInstead?: () => void
}

/** "Enter delivery address": type one, use where you are, or reuse a recent one. */
export function DeliveryAddressStep({
  onChoose,
  onPickupInstead,
}: DeliveryAddressStepProps) {
  const [query, setQuery] = useState('')
  const [locating, setLocating] = useState(false)
  const recentAddresses = useCheckoutFulfilmentStore(
    (state) => state.recentAddresses,
  )
  const ensureIdentity = usePaymentAuth()
  const updateCurrentLocation = useUpdateCurrentLocation()
  const typed = query.trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (typed.length >= 5) onChoose(typed)
    else toast.error('Enter the full delivery address')
  }

  const deliverHere = async () => {
    if (!(await ensureIdentity())) return
    setLocating(true)
    try {
      const position = await getCurrentBrowserLocation()
      const result = await updateCurrentLocation.mutateAsync(position)
      const label = result.location?.label
      if (label) onChoose(label)
      else toast.error('We couldn’t find an address for where you are')
    } catch {
      toast.error('Allow location access, or type the address instead')
    } finally {
      setLocating(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-col">
      <form onSubmit={submit} className="px-4 pt-1 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-[#111827]" />
          <Input
            autoFocus
            value={query}
            maxLength={MAX_ADDRESS_LENGTH}
            onChange={(event) => setQuery(event.target.value)}
            enterKeyHint="go"
            aria-label="Delivery address"
            placeholder="House number, street, area"
            className="h-12 rounded-full border-2 border-[#E5E7EB] pr-12 pl-12 text-[16px] focus-visible:border-[#0A7AFF] focus-visible:ring-0 md:text-[16px]"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setQuery('')}
              aria-label="Clear address"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full text-[#6B7280] hover:bg-transparent"
            >
              <XCircle className="size-5 fill-[#6B7280] text-white" />
            </Button>
          )}
        </div>
      </form>

      <div className="min-h-0 overflow-y-auto bg-[#F9FAFB]">
        {typed.length > 0 && (
          <ChoiceRow
            icon={<MapPin className="size-5 text-[#111827]" />}
            label={`Deliver to “${typed}”`}
            onClick={() => onChoose(typed)}
            disabled={typed.length < 5}
          />
        )}
        <ChoiceRow
          icon={
            locating ? (
              <Spinner />
            ) : (
              <MapPin className="size-6 fill-[#0A7AFF] text-white" />
            )
          }
          label="Deliver to your current location"
          onClick={() => void deliverHere()}
          disabled={locating}
          className="font-bold text-[#0075FF]"
        />
        {recentAddresses.map((address) => (
          <ChoiceRow
            key={address}
            icon={<History className="size-5 text-[#6B7280]" />}
            label={address}
            onClick={() => onChoose(address)}
          />
        ))}
        {onPickupInstead && <PickupInsteadRow onClick={onPickupInstead} />}
      </div>
    </div>
  )
}
