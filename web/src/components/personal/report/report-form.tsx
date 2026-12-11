'use client'

import { useState } from 'react'
import { ChevronDown, CircleAlert } from 'lucide-react'
import {
  Button,
  Label,
  Spinner,
  Textarea,
  showNotificationToast,
} from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import {
  type CategoryOption,
  REPORT_DESCRIPTION_MAX,
  type ReportTarget,
  reportCategoryLabel,
  useSubmitReport,
} from '@/services/reports'
import { EvidenceUpload } from './evidence-upload'

const apiMessage = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } })?.response?.data
    ?.message

const SALE_NOTICE =
  'Disputes are reviewed by Firespot. The merchant will be asked to provide evidence of fulfillment.'

/** What went wrong, more detail and an optional photo, for a sale or an order. */
export function ReportForm({
  target,
  categories,
  notice = SALE_NOTICE,
  onSubmitted,
}: {
  target: ReportTarget
  categories?: ReadonlyArray<CategoryOption>
  notice?: string
  onSubmitted: (reportId: string) => void
}) {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const submit = useSubmitReport()
  const [category, setCategory] = useState<string>()
  const [description, setDescription] = useState('')
  const [proof, setProof] = useState<File>()

  const canSubmit = Boolean(category && description.trim()) && !submit.isPending

  const pickCategory = () =>
    openDrawer({
      type: 'report-category',
      props: { selected: category, onSelect: setCategory, categories },
    })

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!category || !canSubmit) return
    submit.mutate(
      { ...target, category, description: description.trim(), proof },
      {
        onSuccess: (report) => onSubmitted(report._id),
        onError: (error) =>
          showNotificationToast({
            message:
              apiMessage(error) ||
              'Could not submit your report. Please try again.',
            mode: 'error',
          }),
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col">
      <div className="mt-5">
        <Label htmlFor="report-category">What went wrong?</Label>
        {/* Opens the category drawer; styled like our Select trigger. */}
        <button
          id="report-category"
          type="button"
          onClick={pickCategory}
          className="flex h-11 w-full items-center justify-between gap-2 rounded-md border border-[#DDDDDD] bg-transparent px-4 text-left text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm"
        >
          <span className={category ? 'text-black' : 'text-[#9CA3AF]'}>
            {category ? reportCategoryLabel(category) : 'Select one'}
          </span>
          <ChevronDown className="size-4 shrink-0 text-black" />
        </button>
      </div>

      <div className="mt-5">
        <Label htmlFor="report-description">Tell us more</Label>
        <Textarea
          id="report-description"
          maxLength={REPORT_DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Describe what happened..."
        />
        <p className="mt-1 text-right text-xs leading-none text-[#545F6C]">
          {description.length}/{REPORT_DESCRIPTION_MAX}
        </p>
      </div>

      <EvidenceUpload file={proof} onChange={setProof} className="mt-5" />

      <div className="mt-5 flex items-center gap-3 rounded-[12px] border border-[#0000000A] bg-[#F4F4F4] p-3">
        <CircleAlert size={16} className="shrink-0 text-[#00000066]" />
        <p className="text-[12px] text-[#00000066] font-medium">{notice}</p>
      </div>

      <Button type="submit" disabled={!canSubmit} className="mt-5 h-12">
        {submit.isPending ? <Spinner /> : 'Submit report'}
      </Button>
    </form>
  )
}
