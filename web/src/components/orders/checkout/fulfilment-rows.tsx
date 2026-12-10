'use client'

import type { ReactNode } from 'react'
import { ChevronRight, PackageOpen } from 'lucide-react'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'

export const nairaWhole = (value: number) =>
  `NGN ${new Intl.NumberFormat('en-NG', { maximumFractionDigits: 0 }).format(value)}`

/** A plain full-width row: icon, label, trailing value and a chevron. */
export function ChoiceRow({
  icon,
  label,
  trailing,
  onClick,
  disabled,
  className,
}: {
  icon: ReactNode
  label: ReactNode
  trailing?: ReactNode
  onClick: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'h-auto justify-start gap-4 rounded-none px-4 py-4 text-left text-[16px] font-medium text-[#111827] hover:bg-[#F9FAFB]',
        className,
      )}
    >
      <span className="grid size-6 shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
      <ChevronRight className="size-5 shrink-0 text-[#9CA3AF]" />
    </Button>
  )
}

/** A white card row used on the pickup tab. */
export function LocationCard({
  icon,
  title,
  subtitle,
  onClick,
  disabled,
}: {
  icon: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      disabled={disabled}
      className="h-auto w-full justify-start gap-3 rounded-[12px] border border-[#ECEEF1] bg-white px-3 py-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-white disabled:opacity-100"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-bold text-[#111827]">
          {title}
        </span>
        {subtitle && (
          <span className="mt-0.5 block truncate text-[14px] font-medium text-[#6B7280]">
            {subtitle}
          </span>
        )}
      </span>
      <ChevronRight className="size-5 shrink-0 text-[#9CA3AF]" />
    </Button>
  )
}

/** The green "Pickup from physical location · FREE" row. */
export function PickupInsteadRow({ onClick }: { onClick: () => void }) {
  return (
    <ChoiceRow
      onClick={onClick}
      className="bg-[#E6F4EE] text-[#22A45D] hover:bg-[#DDF0E7]"
      icon={
        <span className="grid size-6 place-items-center rounded-[4px] bg-[#22A45D] text-white">
          <PackageOpen className="size-4" />
        </span>
      }
      label="Pickup from physical location"
      trailing={
        <span className="rounded-[4px] bg-[#22C55E] px-1.5 py-0.5 text-[12px] font-bold tracking-[0.5px] text-white">
          FREE
        </span>
      }
    />
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-4 pt-5 pb-2 text-[14px] font-medium text-[#6B7280]">
      {children}
    </p>
  )
}
