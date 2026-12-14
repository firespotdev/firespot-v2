'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from '@bprogress/next/app'
import { AppCard, LoaderCircle, showNotificationToast } from '@/components/ui'
import { AddStaffForm } from '@/components/employees/add-staff-form'
import { StaffCard, type StaffMember } from '@/components/employees/staff-card'
import { ShopSetupScreen } from '@/components/shop/shop-setup-screen'
import { useSetupStepBack } from '@/hooks/use-setup-step-back'
import { usePlanCatalog } from '@/services/merchant-plans'
import { useUpdateEmployeeSetup } from '@/services/shop'
import { useUserProfile } from '@/services/users'
import type { UserProfile } from '@/services/users'

const MAX_STAFF = 99

const errorMessage = (error: unknown) =>
  (error as { response?: { data?: { message?: string } } }).response?.data
    ?.message || 'Could not save. Try again.'

function EmployeeSettingsForm({ profile }: { profile: UserProfile }) {
  const handleBack = useSetupStepBack()
  const update = useUpdateEmployeeSetup()
  const [staff, setStaff] = useState<StaffMember[]>(
    profile.employeeSetup?.staff || [],
  )

  const ownerName = profile.fullName || profile.businessName || 'Shop owner'
  const peopleCount = staff.length + 1

  const addStaff = (person: { name: string; phoneNumber: string }) => {
    if (person.phoneNumber === profile.fullPhoneNumber) {
      return "That's your own number. You're already on the list."
    }
    if (staff.some((member) => member.phoneNumber === person.phoneNumber)) {
      return 'This person is already on the list.'
    }
    if (staff.length >= MAX_STAFF) return 'You can add up to 99 people.'
    setStaff((current) => [
      ...current,
      { ...person, source: 'manual', takesBookings: true },
    ])
    return null
  }

  const editMember = (phoneNumber: string, change: Partial<StaffMember>) =>
    setStaff((current) =>
      current.map((member) =>
        member.phoneNumber === phoneNumber ? { ...member, ...change } : member,
      ),
    )

  const removeMember = (phoneNumber: string) =>
    setStaff((current) =>
      current.filter((member) => member.phoneNumber !== phoneNumber),
    )

  const handleContinue = () =>
    update.mutate(
      {
        employeeCount: peopleCount,
        staff: staff.map((member) => ({
          ...member,
          role: member.role?.trim() || undefined,
        })),
      },
      {
        onSuccess: () => {
          showNotificationToast({ message: 'Employees saved', mode: 'success' })
          handleBack()
        },
        onError: (error: unknown) =>
          showNotificationToast({ message: errorMessage(error), mode: 'error' }),
      },
    )

  return (
    <ShopSetupScreen
      eyebrow="Set up employees"
      title="Give your staff controlled access"
      onBack={handleBack}
      onContinue={handleContinue}
      continueLabel="Done"
      pending={update.isPending}
    >
      <p className="mb-3 mt-7 text-sm font-medium text-[#00000066]">
        {peopleCount} {peopleCount === 1 ? 'person' : 'people'}
      </p>

      <div className="space-y-2">
        <AppCard rounded="12" padding="md" className="flex items-center gap-3">
          <div className="size-10 overflow-hidden rounded-full bg-[#CED7E1]">
            <Image
              src={profile.profilePhotoUrl || '/images/default_avatar.png'}
              alt={ownerName}
              width={40}
              height={40}
              className="size-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-bold uppercase text-[#303030]">
              {ownerName}
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-[#8A919D]">
              Owner (You) · Full access
            </p>
          </div>
        </AppCard>

        {staff.map((member) => (
          <StaffCard
            key={member.phoneNumber}
            member={member}
            onChange={(change) => editMember(member.phoneNumber, change)}
            onRemove={() => removeMember(member.phoneNumber)}
          />
        ))}
      </div>

      <p className="mb-3 mt-8 text-sm font-medium text-[#00000066]">
        Add someone
      </p>
      <AddStaffForm onAdd={addStaff} />
    </ShopSetupScreen>
  )
}

export default function EmployeeSettingsPage() {
  const router = useRouter()
  const { data: profile } = useUserProfile()
  const { data: catalog, isLoading: planLoading } = usePlanCatalog()
  const hasAccess = catalog?.current.effectiveTier === 'PROMAX'

  useEffect(() => {
    if (!planLoading && catalog && !hasAccess) router.replace('/plans')
  }, [catalog, hasAccess, planLoading, router])

  if (planLoading || !profile || !hasAccess) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F5F6F8]">
        <LoaderCircle />
      </div>
    )
  }

  return <EmployeeSettingsForm profile={profile} />
}
