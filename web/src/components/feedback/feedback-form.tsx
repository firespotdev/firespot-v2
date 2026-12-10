import { Star } from 'lucide-react'
import { Button, Label, Spinner } from '@/components/ui'

interface FeedbackFormProps {
  rating: number
  comment: string
  pending: boolean
  onRating: (value: number) => void
  onComment: (value: string) => void
  onSubmit: () => void
}

/** Stars, a comment and Send: the feedback form for payments and orders. */
export function FeedbackForm({
  rating,
  comment,
  pending,
  onRating,
  onComment,
  onSubmit,
}: FeedbackFormProps) {
  return (
    <>
      <div
        role="radiogroup"
        aria-label="Feedback rating"
        className="mt-6 flex justify-center gap-2"
      >
        {Array.from({ length: 5 }, (_, index) => {
          const value = index + 1
          const selected = value <= rating
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} star${value === 1 ? '' : 's'}`}
              onClick={() => onRating(value)}
            >
              <Star
                className={`h-10 w-10 ${
                  selected
                    ? 'fill-[#FDB022] text-[#FDB022]'
                    : 'fill-transparent text-[#4C5563]'
                }`}
                strokeWidth={1}
              />
            </button>
          )
        })}
      </div>

      <Label className="mt-6">Feedback</Label>
      <textarea
        id="feedback-comment"
        value={comment}
        onChange={(event) => onComment(event.target.value)}
        maxLength={500}
        placeholder="How was your experience?"
        className="min-h-40 w-full resize-none rounded-[12px] border border-[#DDDDDD] bg-white px-3.5 py-2.5 text-base font-medium text-black shadow-[0px_4px_8px_0px_#0000000A] outline-none transition-[color,box-shadow] placeholder:font-normal placeholder:text-[#9CA3AF] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />

      <Button
        type="button"
        onClick={onSubmit}
        disabled={
          !rating || !comment.trim() || pending
        }
        className="mt-6"
      >
        {pending ? <Spinner /> : 'Send feedback'}
      </Button>
    </>
  )
}
