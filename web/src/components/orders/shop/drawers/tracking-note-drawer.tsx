'use client'

import { useState } from 'react'
import { Button, Label, Spinner, Textarea, showNotificationToast } from '@/components/ui'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'
import { orderErrorMessage } from '../order-errors'
import { SheetHeader } from './sheet-header'

interface Props {
  order: ShopOrder
  closeDrawer: () => void
}

/** Tracking info: a link or note the customer sees with their order. */
export function TrackingNoteDrawer({ order, closeDrawer }: Props) {
  const [note, setNote] = useState(order.fulfilment.trackingNote ?? '')
  const save = useShopOrderAction((text: string) => ShopOrdersApi.setTrackingNote(order.id, text))
  return (
    <div className="flex flex-col bg-white px-4 pb-8 font-satoshi">
      <SheetHeader title="Tracking info" onClose={closeDrawer} />
      <Label htmlFor="tracking-note">Tracking link or note for the customer</Label>
      <Textarea
        id="tracking-note"
        value={note}
        maxLength={160}
        onChange={(event) => setNote(event.target.value)}
        placeholder="e.g. a tracking link, or ‘Blue Bajaj, arriving by 3 PM’"
        className="mt-1.5 min-h-24"
      />
      <p className="pt-1 text-right text-[12px] text-black/40">{note.length}/160</p>
      <Button
        type="button"
        disabled={save.isPending}
        onClick={() =>
          save.mutate(note, {
            onSuccess: closeDrawer,
            onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
          })
        }
        className="mt-6 h-12 rounded-full text-[16px] font-bold"
      >
        {save.isPending ? <Spinner /> : 'Save'}
      </Button>
    </div>
  )
}
