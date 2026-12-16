'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import {
  Button,
  EmptyState,
  FilterCapsule,
  LoaderCircle,
  showNotificationToast,
} from '@/components/ui'
import { CalendarCard, ShopBookingCard } from '@/components/bookings/shop'
import { OrdersTopBar } from '@/components/orders/shop/orders-top-bar'
import { useSafeBack } from '@/hooks/use-safe-back'
import { useShopBookings, type ShopBookingTab } from '@/services/bookings'
import { useUserProfile } from '@/services/users'

const CHIPS: ShopBookingTab[] = ['requests', 'upcoming', 'completed', 'cancelled']

const isTab = (value: string | null): value is ShopBookingTab =>
  CHIPS.includes(value as ShopBookingTab)

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const SUMMARY: Record<ShopBookingTab, (n: number) => string> = {
  requests: (n) => `${plural(n, 'request')} . Check your calendar and confirm availability`,
  upcoming: (n) => `${plural(n, 'upcoming booking')} . Tap to see details`,
  completed: (n) => `${plural(n, 'past booking')} . Tap to see details`,
  cancelled: (n) => `${plural(n, 'closed request')} . Tap to see details`,
}

const EMPTY: Record<ShopBookingTab, string> = {
  requests:
    'No requests yet. Customers book from your shop link; share it on your status and with your regulars.',
  upcoming: 'No upcoming bookings',
  completed: 'No past bookings yet',
  cancelled: 'No declined or expired requests',
}

const NEXT_TAB: Record<ShopBookingTab, ShopBookingTab> = {
  requests: 'upcoming',
  upcoming: 'completed',
  completed: 'cancelled',
  cancelled: 'requests',
}

const NEXT_LABEL: Record<ShopBookingTab, string> = {
  requests: 'View requests',
  upcoming: 'View upcoming bookings',
  completed: 'View past bookings',
  cancelled: 'View closed requests',
}

/** The white pill under the list, as on Orders. */
const FOOT_PILL =
  'h-11 w-full rounded-xl border border-[#F4F6F8] bg-white text-[13px] leading-4.5 font-medium text-[#6B7280] shadow-[0_4px_8px_0_#0000000A] hover:bg-white'

const CHIP =
  'h-9 shrink-0 border-0 px-4 text-[10px] leading-4 font-bold tracking-[1px] shadow-none'

export default function BookingsPage() {
  return (
    <Suspense>
      <BookingsScreen />
    </Suspense>
  )
}

function BookingsScreen() {
  const close = useSafeBack('/profile')
  const router = useRouter()
  const asked = useSearchParams().get('tab')
  const [tab, setTab] = useState<ShopBookingTab>(isTab(asked) ? asked : 'requests')
  const { data, isPending, isError, refetch } = useShopBookings(tab)
  const { data: profile } = useUserProfile()
  const bookings = data?.bookings ?? []
  const emptyRequests = tab === 'requests' && bookings.length === 0

  const copyShopLink = async () => {
    if (!profile?.id) return
    const url = `${window.location.origin}/business?businessId=${encodeURIComponent(profile.id)}&tab=services`
    try {
      await navigator.clipboard.writeText(url)
      showNotificationToast({ message: 'Shop link copied' })
    } catch {
      showNotificationToast({ message: 'Could not copy the link' })
    }
  }

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F2F4F6] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col">
        <OrdersTopBar onClose={close} section="bookings" />

        <div className="flex flex-1 flex-col gap-4 px-3 pt-4 pb-10">
          <h1 className="text-[32px] leading-9 font-bold tracking-[-0.4px] text-black">
            Bookings
          </h1>

          <div className="-mr-3 flex gap-2 overflow-x-auto pr-3 [scrollbar-width:none]">
            {CHIPS.map((chip) => {
              const count = data?.counts[chip]
              const label =
                chip === 'requests' && count ? `REQUESTS (${count})` : chip.toUpperCase()
              return (
                <FilterCapsule
                  key={chip}
                  label={label}
                  isActive={tab === chip}
                  onClick={() => setTab(chip)}
                  className={
                    tab === chip
                      ? CHIP
                      : `${CHIP} bg-[#E5E7EB]/60 text-black hover:bg-[#E5E7EB]`
                  }
                />
              )
            })}
          </div>

          <div className="h-px bg-[#F1F1F1]" />

          <CalendarCard
            upcoming={data?.counts.upcoming}
            onOpen={() => router.push('/bookings/calendar')}
          />

          {isPending ? (
            <div className="flex flex-1 items-center justify-center py-20">
              <LoaderCircle innerBg="#F8F9FA" />
            </div>
          ) : isError ? (
            <EmptyState
              emoji="⚠️"
              title="Couldn't load bookings"
              details="Check your connection and try again."
              cta={<Button onClick={() => void refetch()}>Try again</Button>}
            />
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p
                  className={`text-[12px] leading-4 font-medium text-[#6B7280] ${bookings.length === 0 ? 'text-center' : ''}`}
                >
                  {bookings.length === 0 ? EMPTY[tab] : SUMMARY[tab](bookings.length)}
                </p>
                {bookings.map((booking) => (
                  <ShopBookingCard key={booking.id} booking={booking} />
                ))}
              </div>

              {emptyRequests ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void copyShopLink()}
                  className={FOOT_PILL}
                >
                  Copy shop link
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setTab(NEXT_TAB[tab])}
                  className={FOOT_PILL}
                >
                  {NEXT_LABEL[NEXT_TAB[tab]]}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
