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
        'h-auto justify-start gap-2 rounded-none bg-white px-3 py-2.5 text-left text-[14px] leading-5 font-medium text-black hover:bg-[#F9FAFB]',
        className,
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
      <ChevronRight className="size-4 shrink-0 text-[#BDBDBD]" />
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
      className="h-auto w-full justify-start gap-3 rounded-[10px] border border-[#F1F1F1] bg-white p-3 text-left shadow-[0px_4px_8px_0px_#0000000A] hover:bg-white disabled:opacity-100"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] leading-5 font-bold text-black">
          {title}
        </span>
        {subtitle && (
          <span className="block truncate text-[12px] leading-4 font-medium text-black/50">
            {subtitle}
          </span>
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#BDBDBD]" />
    </Button>
  )
}

/** The green "Pickup from physical location · FREE" row. */
export function PickupInsteadRow({ onClick }: { onClick: () => void }) {
  return (
    <ChoiceRow
      onClick={onClick}
      className="bg-[#24C166]/8 font-bold text-[#33A061] hover:bg-[#24C166]/12"
      icon={
        <span className="grid size-6 place-items-center rounded-[4px] bg-[#33A061] text-white">
          <PackageOpen className="size-4" />
        </span>
      }
      label="Pickup from physical location"
      trailing={
        <span className="rounded-[4px] bg-[#24C166] px-1 py-1 text-[10px] leading-2 font-bold text-white">
          FREE
        </span>
      }
    />
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-4 pt-6 pb-2 text-[12px] leading-4 font-medium text-black/50">
      {children}
    </p>
  )
}
