'use client'

import { useState } from 'react'
import { ArrowLeftIcon, InfoIcon, PencilSimpleLineIcon, XIcon } from '@phosphor-icons/react'
import { useDrawerStore } from '@/services/drawer'
import { Button, Input, Spinner, TabSwitch, showNotificationToast } from '@/components/ui'
import { ShopOrdersApi, useShopOrderAction, type ShopOrder } from '@/services/orders'
import { orderErrorMessage } from '../order-errors'
import { ngn } from '../order-format'
import { refundableLeft } from '../order-refunds'

type Kind = 'full' | 'part'

const KINDS: Array<{ label: string; value: Kind }> = [
  { label: 'REFUND IN FULL', value: 'full' },
  { label: 'REFUND IN PART', value: 'part' },
]

const AMOUNT_CLASS = 'font-sofia-pro text-[32px] leading-7 font-medium tracking-[-2px]'

interface Props {
  order: ShopOrder
  closeDrawer: () => void
  /** Starts on Refund in part with this reason, e.g. from a dispute. */
  initialReason?: string
}

const naira = (amount: number) =>
  amount.toLocaleString('en-NG', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  })

/** Refund a completed order in full or in part. It comes out of the next payout. */
export function RefundOrderDrawer({ order, closeDrawer, initialReason }: Props) {
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)
  const left = refundableLeft(order)
  const [kind, setKind] = useState<Kind>(initialReason ? 'part' : 'full')
  const [amountText, setAmountText] = useState('')
  const [reason, setReason] = useState(initialReason ?? '')
  const [editing, setEditing] = useState(true)
  const [key] = useState(() => crypto.randomUUID())
  const amount = Number(amountText.replace(/,/g, ''))
  const partOk = amount > 0 && amount <= left && reason.trim().length > 0
  const value = kind === 'full' ? left : Number.isFinite(amount) ? amount : 0
  const who = order.customer.name?.split(' ')[0] || 'the customer'
  const note = `${reason.trim() ? `${reason.trim().replace(/\.$/, '')}. ` : ''}The refund goes back to how ${who} paid and comes out of your next payout.`
  const refund = useShopOrderAction(
    (input: { kind: 'full' | 'part'; amount: number; reason?: string }) =>
      ShopOrdersApi.refund(order.id, {
        ...input,
        idempotencyKey: `${key}-${input.kind}-${input.amount}`,
      }),
  )

  const submit = () =>
    refund.mutate(
      {
        kind: kind === 'full' && left === order.total ? 'full' : 'part',
        amount: value,
        reason:
          kind === 'part'
            ? reason.trim()
            : left < order.total
              ? 'Refund of the rest of the order'
              : undefined,
      },
      {
      onSuccess: (updated) => {
        closeAll()
        const waiting = updated.refunds[0]?.status === 'pending_approval'
        showNotificationToast({
          message: waiting
            ? 'Refund sent to Firespot for approval.'
            : `${ngn(value)} is on its way back to ${who}.`,
        })
      },
      onError: (error) => showNotificationToast({ message: orderErrorMessage(error) }),
    })

  return (
    <div className="flex flex-col bg-[#F4F6F8] font-satoshi">
      <header className="flex h-16 items-center gap-2 border-b border-[#EBEBEB] px-2">
        <Button type="button" variant="ghost" aria-label="Back" onClick={closeDrawer} className="size-10 p-0 hover:bg-transparent">
          <ArrowLeftIcon className="size-6" />
        </Button>
        <TabSwitch
          value={kind}
          onChange={setKind}
          options={KINDS}
          maxW="max-w-[247px]"
          bgClassName="bg-[#EBEDF0]"
          activeClassName="bg-white text-black font-bold shadow-[0_4px_8px_0_#0000000A]"
          inactiveClassName="text-black font-bold"
          className="mx-auto h-9 text-[10px] tracking-[1px]"
        />
        <Button type="button" variant="ghost" aria-label="Close" onClick={closeDrawer} className="size-10 p-0 hover:bg-transparent">
          <XIcon className="size-6" />
        </Button>
      </header>
      <div className="flex flex-col gap-4 px-3 py-1">
        <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_4px_8px_0_#0000000A]">
          <div className="flex items-center justify-between border-b border-[#F1F1F1] p-4">
            <div className="flex flex-col gap-2">
              <span className="text-[12px] leading-4 font-medium text-[#64748B]">Refund now</span>
              <span className={`${AMOUNT_CLASS} text-[#34C759]`}>₦ {naira(value)}</span>
            </div>
            {kind === 'part' && !editing && (
              <Button
                type="button"
                onClick={() => setEditing(true)}
                className="h-8 w-auto gap-1 rounded-md border border-[#F1F1F1] bg-[#F4F6F8] px-2 text-[14px] font-medium text-black hover:bg-[#ECEEF0]"
              >
                <PencilSimpleLineIcon className="size-4" /> Edit
              </Button>
            )}
          </div>
          {kind === 'part' && editing && (
            <div className="flex flex-col gap-3 border-b border-[#F1F1F1] p-4">
              <Input
                inputMode="decimal"
                aria-label="Amount to refund"
                placeholder={`Amount, up to ${ngn(left)}`}
                value={amountText}
                onChange={(event) => setAmountText(event.target.value.replace(/[^\d.,]/g, ''))}
              />
              <Input
                aria-label="Why you are refunding"
                placeholder="What went wrong? e.g. La flame cologne was missing"
                maxLength={200}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <Button
                type="button"
                disabled={!partOk}
                onClick={() => setEditing(false)}
                className="h-10 rounded-[40px] bg-[#F1F1F1] text-[14px] font-bold text-black hover:bg-[#E9E9E9]"
              >
                Done
              </Button>
            </div>
          )}
          <div className="flex flex-col gap-2 p-4">
            <span className="text-[12px] leading-4 font-medium text-[#64748B]">
              {left < order.total ? 'Left to refund' : 'Customer paid'}
            </span>
            <span className={`${AMOUNT_CLASS} text-black`}>₦ {naira(left)}</span>
          </div>
        </div>
        <p className="flex gap-2 rounded-xl border-2 border-black/4 bg-[#F4F4F4] p-3 text-[12px] leading-4 font-medium text-black/40">
          <InfoIcon className="mt-0.5 size-4 shrink-0" />
          {note}
        </p>
      </div>
      <div className="px-3 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
        <Button
          type="button"
          disabled={refund.isPending || value <= 0 || (kind === 'part' && (!partOk || editing))}
          onClick={submit}
          className="h-12 w-full rounded-full bg-black text-[16px] leading-6 font-bold text-white hover:bg-black/90"
        >
          {refund.isPending ? <Spinner /> : `Refund ${ngn(value)}`}
        </Button>
      </div>
    </div>
  )
}
