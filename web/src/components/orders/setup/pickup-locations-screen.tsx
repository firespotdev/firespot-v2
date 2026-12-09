'use client'

import { useState } from 'react'
import {
  PencilSimpleLineIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react'
import { isAxiosError } from 'axios'
import {
  Button,
  ConfirmDialog,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import { useAddSpot } from '@/components/spots/use-add-spot'
import { useSafeBack } from '@/hooks/use-safe-back'
import { cn } from '@/lib/utils'
import { useDrawerStore } from '@/services/drawer'
import { useDeleteSpot, useSpots, type Spot } from '@/services/spots'
import { SetupHeader } from './setup-header'

const ICON_BUTTON =
  'size-9 min-h-9 min-w-9 rounded-[10px] bg-[#F1F1F1] p-0 text-black hover:bg-[#E5E7EB] disabled:bg-[#F6F6F6] disabled:opacity-100 disabled:text-[#C7C7CC]'

function LocationRow({
  spot,
  onEdit,
  onRemove,
}: {
  spot: Spot
  onEdit: () => void
  onRemove: () => void
}) {
  const pickup = spot.pickupEnabled !== false
  return (
    <div className="flex items-center gap-3 border-b border-[#F1F1F1] bg-white py-3 pr-3 pl-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="flex min-w-0 text-[14px] leading-[18px] font-bold text-[#111827]">
          <span className="truncate">{spot.name}</span>
          <span className="shrink-0 whitespace-pre">
            {` · pickup ${pickup ? 'on' : 'off'}`}
          </span>
        </p>
        <p className="truncate text-[12px] leading-4 font-medium text-[#6B7280]">
          {spot.address || spot.city || 'No address yet'}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          aria-label={`Edit ${spot.name}`}
          onClick={onEdit}
          className={ICON_BUTTON}
        >
          <PencilSimpleLineIcon size={16} className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label={
            spot.isPrimary
              ? 'Your main spot can’t be removed'
              : `Remove ${spot.name}`
          }
          disabled={spot.isPrimary}
          onClick={onRemove}
          className={ICON_BUTTON}
        >
          <TrashIcon size={16} className="size-4" />
        </Button>
      </div>
    </div>
  )
}

/** Set up orders → the shop's locations, and whether each offers pickup. */
export function PickupLocationsScreen() {
  const back = useSafeBack('/settings/fulfillment/delivery')
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { data, isLoading, isError, refetch } = useSpots()
  const deleteSpot = useDeleteSpot()
  const [removing, setRemoving] = useState<Spot | null>(null)
  const spots = (data ?? []).filter((spot) => spot.isActive)
  const addSpot = useAddSpot(spots.length)

  const remove = async () => {
    if (!removing) return
    try {
      await deleteSpot.mutateAsync(removing._id)
      showNotificationToast({ message: 'Spot removed', mode: 'success' })
      setRemoving(null)
    } catch (error) {
      showNotificationToast({
        message:
          (isAxiosError(error) && error.response?.data?.message) ||
          'Could not remove this spot. Try again.',
        mode: 'error',
      })
    }
  }

  return (
    <div className="min-h-dvh bg-[#F4F6F8] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <SetupHeader title="Locations" onBack={back} />

        <div className="px-4 pt-0 pb-4">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <LoaderCircle innerBg="#F4F6F8" />
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-[14px] font-medium text-[#6B7280]">
                Couldn&apos;t load your locations.
              </p>
              <Button
                variant="outline"
                onClick={() => refetch()}
                className="w-auto px-6"
              >
                Try again
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-[10px] border border-[#F1F1F1] shadow-[0px_4px_8px_0px_#0000000A]">
              {spots.map((spot) => (
                <LocationRow
                  key={spot._id}
                  spot={spot}
                  onEdit={() =>
                    openDrawer({ type: 'spot-form', props: { spot } })
                  }
                  onRemove={() => setRemoving(spot)}
                />
              ))}
              <Button
                type="button"
                variant="ghost"
                onClick={addSpot}
                className={cn(
                  'h-11 w-full justify-start gap-3 rounded-none bg-white px-4 text-[14px] font-medium text-[#0075FF] hover:bg-white hover:text-[#0075FF]',
                )}
              >
                <PlusIcon size={20} className="size-5" />
                Add another store
              </Button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this spot?"
        description="Customers will no longer see it, and its monthly charge stops."
        confirmLabel="Remove"
        variant="danger"
        isLoading={deleteSpot.isPending}
        onConfirm={remove}
      />
    </div>
  )
}
