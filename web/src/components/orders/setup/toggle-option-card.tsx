import type { ReactNode } from 'react'
import { Switch } from '@/components/ui'

/** A setup choice: coloured icon tile, title, one-line hint and a switch. */
export function ToggleOptionCard({
  icon,
  iconBg,
  title,
  subtitle,
  checked,
  onCheckedChange,
}: {
  icon: ReactNode
  iconBg: string
  title: string
  subtitle: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center gap-2 rounded-[12px] border border-[#F1F1F1] bg-white px-3 py-[11px] shadow-[0px_4px_8px_0px_#0000000A]">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
        style={{ background: iconBg }}
      >
        {icon}
      </span>
      <span className="ml-1 flex min-w-0 flex-1 flex-col">
        <span className="text-[14px] leading-[19px] font-bold text-[#0F172A]">
          {title}
        </span>
        <span className="truncate text-[12px] leading-4 font-medium text-[#64748B]">
          {subtitle}
        </span>
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={title}
      />
    </div>
  )
}
