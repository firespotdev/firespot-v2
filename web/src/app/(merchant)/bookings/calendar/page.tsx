'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { LoaderCircle } from '@/components/ui'
import { CalendarScreen } from '@/components/bookings/calendar/calendar-screen'
import { EVERYONE, asStatus } from '@/components/bookings/calendar/calendar-format'
import { todayIn } from '@/services/bookings'

const DATE = /^\d{4}-\d{2}-\d{2}$/

function CalendarRoute() {
  const params = useSearchParams()
  const date = params.get('date')
  return (
    <CalendarScreen
      view={{
        date: date && DATE.test(date) ? date : todayIn(),
        staff: params.get('staff') || EVERYONE,
        status: asStatus(params.get('status')),
      }}
    />
  )
}

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-[#F4F6F8]">
          <LoaderCircle innerBg="#F4F6F8" />
        </div>
      }
    >
      <CalendarRoute />
    </Suspense>
  )
}
