'use client'

import { X } from 'lucide-react'
import { AppCard, Button, Input, Switch } from '@/components/ui'
import type { EmployeeSetup } from '@/services/auth/interface'

export type StaffMember = EmployeeSetup['staff'][number]

/** One person on the roster: their role and whether they take bookings. */
export function StaffCard({
  member,
  onChange,
  onRemove,
}: {
  member: StaffMember
  onChange: (change: Partial<StaffMember>) => void
  onRemove: () => void
}) {
  return (
    <AppCard rounded="12" padding="md">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#E9EDF1] text-sm font-bold text-[#64748B]">
          {member.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold uppercase text-[#303030]">
            {member.name}
          </p>
          <p className="mt-0.5 text-[13px] font-medium text-[#8A919D]">
            {member.phoneNumber}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={onRemove}
          aria-label={`Remove ${member.name}`}
          className="size-9 p-0"
        >
          <X className="size-4 text-[#A6ADB7]" />
        </Button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Input
          value={member.role ?? ''}
          onChange={(event) => onChange({ role: event.target.value })}
          placeholder="Role, e.g. Stylist"
          maxLength={40}
          aria-label={`${member.name}'s role`}
          className="h-10 flex-1 text-[14px]"
        />
        <label className="flex shrink-0 items-center gap-2 text-[12px] font-medium text-[#64748B]">
          Takes bookings
          <Switch
            checked={member.takesBookings === true}
            onCheckedChange={(takesBookings) => onChange({ takesBookings })}
          />
        </label>
      </div>
    </AppCard>
  )
}
