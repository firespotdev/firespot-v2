'use client'

import { useState } from 'react'
import { UserPlusIcon } from '@phosphor-icons/react'
import { AppCard, Button, Input, Label } from '@/components/ui'
import { PhoneInput } from '@/components/ui/phone-input'

/** 0803… or 803… to +234803…; null when it isn't a Nigerian mobile number. */
export function toNigerianPhone(digits: string): string | null {
  const local = digits.startsWith('0') ? digits.slice(1) : digits
  return /^\d{10}$/.test(local) ? `+234${local}` : null
}

/** Typed in by the owner: a name and a Nigerian phone number. */
export function AddStaffForm({
  onAdd,
}: {
  /** Returns an error to show, or null once the person is added. */
  onAdd: (person: { name: string; phoneNumber: string }) => string | null
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleAdd = () => {
    const phoneNumber = toNigerianPhone(phone)
    if (!name.trim()) return setError('Enter their name.')
    if (!phoneNumber) return setError('Enter a Nigerian phone number.')
    const problem = onAdd({ name: name.trim(), phoneNumber })
    setError(problem)
    if (!problem) {
      setName('')
      setPhone('')
    }
  }

  return (
    <AppCard rounded="12" padding="md" className="space-y-3">
      <div>
        <Label htmlFor="staff-name">Name</Label>
        <Input
          id="staff-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="eg. Ada Okeke"
          maxLength={120}
        />
      </div>
      <div>
        <Label htmlFor="staff-phone">Phone number</Label>
        <PhoneInput id="staff-phone" value={phone} onChange={setPhone} />
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-[#EB445A]">
          {error}
        </p>
      )}
      <Button
        type="button"
        variant="secondary"
        onClick={handleAdd}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#EEEEEE] text-[12px] font-bold tracking-[1px] text-black"
      >
        <UserPlusIcon className="size-5" />
        ADD STAFF
      </Button>
    </AppCard>
  )
}
