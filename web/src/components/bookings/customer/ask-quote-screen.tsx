'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronDown, ChevronRight, Info, Paperclip, Upload, X } from 'lucide-react'
import { MerchantAvatar } from '@/components/layout/MerchantAvatar'
import { BackButton, Button, Spinner, Textarea } from '@/components/ui'
import { DateField, TimePills } from '@/components/bookings/date-and-times'
import { cn } from '@/lib/utils'
import {
  formatSlotDay,
  todayIn,
  useBookingSlots,
  type BookableService,
} from '@/services/bookings'

/** "What do you need?" is drawn with a 160-character count. */
export const ASK_NOTE_MAX = 160
/** Most reference photos one request carries. */
export const ASK_PHOTOS_MAX = 3

const LABEL = 'text-[13px] font-medium text-[#6B7280]'
const CARD = 'rounded-[12px] border border-[#F1F1F1] bg-white'

interface AskQuoteScreenProps {
  businessId: string
  shop: { name: string; imageUrl?: string }
  service: BookableService
  photos: string[]
  uploading: boolean
  onAddPhoto: (file: File) => void
  onRemovePhoto: (url: string) => void
  sending: boolean
  onSend: (input: { startsAt: string; note: string }) => void
  onBack: () => void
  onOpenService: () => void
}

/** Quotes / Ask: when, what, and photos for a quote-first service. */
export function AskQuoteScreen({
  businessId,
  shop,
  service,
  photos,
  uploading,
  onAddPhoto,
  onRemovePhoto,
  sending,
  onSend,
  onBack,
  onOpenService,
}: AskQuoteScreenProps) {
  const [date, setDate] = useState(todayIn)
  const [slot, setSlot] = useState<string>()
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const slots = useBookingSlots(businessId, [service.id], date, undefined, true)
  const ready = Boolean(slot) && note.trim().length > 0 && !uploading

  return (
    <div className="mx-auto flex min-h-dvh max-w-125 flex-col bg-[#F4F6F8] font-satoshi">
      <header className="sticky top-0 z-30 flex h-13 items-center justify-between bg-[#F4F6F8] px-4">
        <BackButton onClick={onBack} />
        <h1 className="text-[16px] font-bold text-black">Ask for a quote</h1>
        <span className="size-9" />
      </header>

      <div className="flex flex-1 flex-col gap-5 px-4 pt-2 pb-8">
        <Button
          type="button"
          variant="ghost"
          onClick={onOpenService}
          className={cn(
            CARD,
            'h-auto w-full justify-start gap-3 p-3 text-left hover:bg-white',
          )}
        >
          <MerchantAvatar profilePhotoUrl={shop.imageUrl} alt={shop.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold text-black">
              {shop.name}
            </span>
            <span className="block truncate text-[13px] font-medium text-[#6B7280]">
              {service.name}
            </span>
          </span>
          <span className="text-right">
            <span className="block text-[14px] font-bold text-black">
              Quote first
            </span>
            <span className="block text-[13px] font-medium text-[#D9741F]">
              No fixed price
            </span>
          </span>
          <ChevronRight className="size-4 text-[#9CA3AF]" />
        </Button>

        <div className="flex flex-col gap-2">
          <p className={LABEL}>When do you need it?</p>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setPicking((open) => !open)}
            aria-expanded={picking}
            className="flex h-12 w-full items-center justify-between rounded-[10px] border border-[#DDDDDD] bg-white px-4 text-[15px] font-medium text-black hover:bg-white hover:text-black"
          >
            {slot ? formatSlotDay(slot, slots.data?.timeZone) : 'Pick a time'}
            <ChevronDown className="size-4" />
          </Button>
          {picking && (
            <div className={cn(CARD, 'flex flex-col gap-5 p-3')}>
              <DateField
                date={date}
                onDate={(next) => {
                  setDate(next)
                  setSlot(undefined)
                }}
              />
              <TimePills
                key={date}
                slots={slots.data?.slots}
                timeZone={slots.data?.timeZone}
                isLoading={slots.isPending}
                picked={slot}
                onPick={(picked) => {
                  setSlot(picked)
                  setPicking(false)
                }}
              />
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className={LABEL}>What do you need?</p>
          <Textarea
            value={note}
            maxLength={ASK_NOTE_MAX}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Say what you'd like done, for whom and where"
            className="min-h-24 rounded-[10px] bg-white text-[15px]"
          />
          <p className="text-right text-[12px] font-medium text-[#6B7280]">
            {note.length}/{ASK_NOTE_MAX}
          </p>
        </div>

        <div className={cn(CARD, 'flex flex-col gap-3 p-4')}>
          <div className="flex items-center gap-3">
            <Paperclip className="size-5 text-[#6B7280]" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold text-black">Add photos</p>
              <p className="text-[13px] font-medium text-[#6B7280]">
                Styles you like (optional)
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              disabled={uploading || photos.length >= ASK_PHOTOS_MAX}
              onClick={() => fileInput.current?.click()}
              className="h-9 w-auto gap-2 rounded-full bg-[#F1F1F1] px-4 text-[10px] font-bold tracking-[1px] text-black hover:bg-[#E5E7EB] hover:text-black"
            >
              {uploading ? <Spinner /> : <Upload className="size-4" />}
              UPLOAD
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) onAddPhoto(file)
                event.target.value = ''
              }}
            />
          </div>
          {photos.length > 0 && (
            <div className="flex gap-2">
              {photos.map((url) => (
                <div
                  key={url}
                  className="relative size-16 overflow-hidden rounded-[8px] bg-[#F3F4F6]"
                >
                  <Image src={url} alt="" fill sizes="64px" className="object-cover" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove photo"
                    onClick={() => onRemovePhoto(url)}
                    className="absolute top-0.5 right-0.5 size-5 rounded-full bg-black/60 p-0 text-white hover:bg-black/70 hover:text-white"
                  >
                    <X className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2 rounded-[12px] bg-[#EEF0F3] p-3">
          <Info className="mt-0.5 size-4 shrink-0 text-[#6B7280]" />
          <p className="text-[13px] font-medium text-[#6B7280]">
            The shop replies with a price within 24 hours. You only pay a
            deposit if you accept it.
          </p>
        </div>

        <Button
          type="button"
          disabled={!ready || sending}
          onClick={() => slot && onSend({ startsAt: slot, note: note.trim() })}
          className="h-12 w-full rounded-full bg-black text-[16px] font-bold text-white hover:bg-black/90 disabled:bg-black/40"
        >
          {sending ? <Spinner /> : 'Send request'}
        </Button>
      </div>
    </div>
  )
}
