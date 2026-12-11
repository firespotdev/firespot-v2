'use client'

import { useRef } from 'react'
import { Paperclip, Upload, X } from 'lucide-react'
import { Button, showNotificationToast } from '@/components/ui'
import { cn } from '@/lib/utils'

const MAX_PROOF_BYTES = 10 * 1024 * 1024

/** "Add evidence": one optional photo or screenshot, up to 10 MB. */
export function EvidenceUpload({
  file,
  onChange,
  hint = 'Photo or screenshot (optional)',
  className,
}: {
  file?: File
  onChange: (file?: File) => void
  hint?: string
  className?: string
}) {
  const input = useRef<HTMLInputElement>(null)

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    if (chosen.size > MAX_PROOF_BYTES) {
      showNotificationToast({ message: 'Choose a photo under 10 MB.', mode: 'error' })
      return
    }
    onChange(chosen)
  }

  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-[12px] bg-white px-2 py-4 shadow-[0px_0px_0px_1px_#E5E7EB]',
        className,
      )}
    >
      <div className="flex size-9 items-center justify-center">
        <Paperclip className="size-5 shrink-0 text-[#6B7280]" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium text-black">Add evidence</p>
        <p className="truncate text-[12px] font-medium text-[#6B7280]">
          {file ? file.name : hint}
        </p>
      </div>
      {file ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onChange(undefined)}
          aria-label="Remove photo"
          className="size-9 shrink-0 rounded-full bg-[#F1F1F1] p-0 hover:bg-[#E9E9E9]"
        >
          <X className="size-4.5" />
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          onClick={() => input.current?.click()}
          className="h-9 w-auto shrink-0 gap-2 rounded-full bg-[#0000000A] px-3.5 text-[10px] font-bold tracking-[1px] text-black hover:bg-[#00000014]"
        >
          <Upload className="size-4" strokeWidth={2} />
          UPLOAD
        </Button>
      )}
      <input ref={input} type="file" accept="image/*" onChange={pick} className="hidden" />
    </div>
  )
}
