'use client'

import Link from 'next/link'
import { Moneys } from 'iconsax-reactjs'
import { CalendarBlankIcon, CaretRightIcon } from '@phosphor-icons/react'
import { OverlappingAvatars } from '@/components/layout'
import { MerchantQuickActionCard } from '@/components/merchant/merchant-quick-actions'
import { ActionList, ActionListItem, EmptyState, LoaderCircle } from '@/components/ui'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { formatSlotTime, useCustomerBookings, type ShopBooking } from '@/services/bookings'
import { formatCurrency } from '@/lib/utils'
import { useAuthStore } from '@/services/auth'
import type { Customer } from '@/services/customers/customersApi'
import { money, serviceCount, shortDay } from '@/components/bookings/booking-format'
import { customerBookingGroups, CUSTOMER_STATUS } from './customer-bookings'

/** "Knotless braids + 1 more". */
const servicesTitle = (booking: ShopBooking) => {
  const [first, ...rest] = booking.services
  return rest.length ? `${first?.name} + ${rest.length} more` : (first?.name ?? 'Booking')
}

/** "Thu 19 Nov · 10:00 AM · with Ada", or anyone free. */
const whenLine = (booking: ShopBooking) =>
  `${shortDay(booking.startsAt)} · ${formatSlotTime(booking.startsAt)} · ${
    booking.staffName ? `with ${booking.staffName}` : 'anyone free'
  }`

/** Customers / Details / Bookings: what's coming up, then what's past. */
export function CustomerBookingsTab({ customer }: { customer: Customer }) {
  const user = useAuthStore((state) => state.user)
  const { data, isPending } = useCustomerBookings(customer._id)

  if (isPending) {
    return (
      <div className="flex justify-center py-10">
        <LoaderCircle innerBg="#F4F6F8" />
      </div>
    )
  }

  const groups = customerBookingGroups(data?.bookings ?? [])
  const next = groups.upcoming[0]

  return (
    <div className="mt-4 flex flex-col">
      {next && (
        <MerchantQuickActionCard
          className="mb-3"
          action={{
            id: 'upcoming-bookings',
            title: `${groups.upcoming.length} upcoming booking${groups.upcoming.length === 1 ? '' : 's'}`,
            subtitle: `${shortDay(next.startsAt)}, ${formatSlotTime(next.startsAt)} · ${serviceCount(next.services.length)}`,
            href: `/bookings/${next.id}`,
            gradient: 'linear-gradient(135deg, #FB5012 0%, #D72483 100%)',
            icon: <Moneys size={24} color="white" />,
          }}
        />
      )}

      <ActionList rounded="12" className="mb-6">
        <ActionListItem
          as="div"
          className="p-3"
          title={
            <span className="text-[16px] font-bold text-black">
              {groups.booked} booking{groups.booked === 1 ? '' : 's'}
              {groups.noShows > 0 ? ` · ${groups.noShows} no-show${groups.noShows === 1 ? '' : 's'}` : ''}
            </span>
          }
          subtitle={`${money(groups.bookedTotal)} booked so far`}
          trailing={
            <OverlappingAvatars
              primaryPhotoUrl={customer.profilePhotoUrl}
              secondaryPhotoUrl={user?.businessImageUrl || user?.profilePhotoUrl}
              bankName={user?.bankName}
            />
          }
        />
      </ActionList>

      {groups.upcoming.length + groups.past.length === 0 ? (
        <div className="py-6">
          <EmptyState
            emoji={
              <div className="relative mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-[#EBF3FE]">
                <CalendarBlankIcon className="size-8 text-[#407BFF]" />
              </div>
            }
            title="No bookings yet"
            details="Bookings this customer makes will show here."
            cta={null}
          />
        </div>
      ) : (
        <div className="space-y-6">
          <BookingGroup title="Upcoming" bookings={groups.upcoming} customer={customer} />
          <BookingGroup title="Past" bookings={groups.past} customer={customer} />
          <p className="pb-2 text-center text-xs font-medium text-[#00000066]">
            You’ve reached the end of the list
          </p>
        </div>
      )}
    </div>
  )
}

function BookingGroup({
  title,
  bookings,
  customer,
}: {
  title: string
  bookings: ShopBooking[]
  customer: Customer
}) {
  if (bookings.length === 0) return null
  return (
    <section>
      <h3 className="mb-2 text-[15px] font-bold text-black">{title}</h3>
      <div className="divide-y divide-[#F1F1F1] overflow-hidden rounded-[12px] border border-[#F4F6F8] bg-white shadow-[0px_4px_12px_0px_#00000008]">
        {bookings.map((booking) => {
          const status = CUSTOMER_STATUS[booking.status]
          return (
            <Link
              key={booking.id}
              href={`/bookings/${booking.id}`}
              className="flex items-center gap-3 px-3 py-3"
            >
              <Avatar className="size-10">
                <AvatarImage src={customer.profilePhotoUrl} alt="" />
                <AvatarFallback>{customer.name?.charAt(0).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] leading-5 font-bold text-black">
                  {servicesTitle(booking)}
                </span>
                <span className="truncate text-[13px] leading-4.5 font-medium text-[#6B7280]">
                  {whenLine(booking)}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className="text-[15px] leading-5 font-bold text-black">
                  ₦{formatCurrency(booking.total)}
                </span>
                <span className={`text-[13px] leading-4.5 font-medium ${status.className}`}>
                  {status.label}
                </span>
              </span>
              <CaretRightIcon weight="bold" className="size-4 text-[#BDBDBD]" aria-hidden />
            </Link>
          )
        })}
      </div>
    </section>
  )
}
