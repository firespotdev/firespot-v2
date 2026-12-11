'use client'

import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button, Label, Spinner, Textarea, showNotificationToast } from '@/components/ui'
import { EvidenceUpload } from '@/components/personal/report/evidence-upload'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'
import { orderErrorMessage } from '../order-errors'
import { SheetHeader } from './sheet-header'

const NOTE_MAX = 160

interface Props {
  order: ShopOrder
  closeDrawer: () => void
}

/** Reply with proof: the shop's side of a dispute, sent once. */
export function DisputeReplyDrawer({ order, closeDrawer }: Props) {
  const [note, setNote] = useState('')
  const [proof, setProof] = useState<File>()
  const send = useShopOrderAction((input: { note: string; proof?: File }) =>
    ShopOrdersApi.replyToDispute(order.id, input),
  )
  const dispute = order.dispute

  const submit = () =>
    send.mutate(
      { note: note.trim(), proof },
      {
        onSuccess: () => {
          closeDrawer()
          showNotificationToast({ message: 'Reply sent to Firespot' })
        },
        onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
      },
    )

  return (
    <div className="flex flex-col bg-[#F4F6F8] px-3 pb-8 font-satoshi">
      <SheetHeader
        title="Reply with proof"
        subtitle={dispute?.reason}
        onClose={closeDrawer}
      />
      <Label htmlFor="dispute-reply">What happened on your side?</Label>
      <Textarea
        id="dispute-reply"
        value={note}
        maxLength={NOTE_MAX}
        onChange={(event) => setNote(event.target.value)}
        placeholder="e.g. Both items were packed and the rider confirmed delivery"
        className="mt-1.5 min-h-24 bg-white"
      />
      <p className="pt-1 text-right text-[12px] text-black/40">
        {note.length}/{NOTE_MAX}
      </p>
      <EvidenceUpload
        file={proof}
        onChange={setProof}
        hint="Photo of the package (optional)"
        className="mt-3"
      />
      <div className="mt-3 flex items-center gap-3 rounded-[12px] border border-[#0000000A] bg-[#F4F4F4] p-3">
        <CircleAlert className="size-4 shrink-0 text-[#00000066]" />
        <p className="text-[12px] font-medium text-[#00000066]">
          You can reply once. Firespot reviews both sides with the handover record
          and the timeline.
        </p>
      </div>
      <Button
        type="button"
        disabled={!note.trim() || send.isPending}
        onClick={submit}
        className="mt-4 h-12 rounded-[40px]"
      >
        {send.isPending ? <Spinner /> : 'Send reply'}
      </Button>
    </div>
  )
}
