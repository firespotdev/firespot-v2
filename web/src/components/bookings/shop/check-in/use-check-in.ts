'use client'

import { useCallback } from 'react'
import { useRouter } from '@bprogress/next/app'
import { showNotificationToast } from '@/components/ui'
import { useDrawerStore } from '@/services/drawer'
import {
  useShopBooking,
  useShopBookingDay,
  type CheckInProof,
  type ShopBooking,
} from '@/services/bookings'

/**
 * Checks the customer in with their QR, PIN, or neither. When nobody was
 * assigned and the shop has staff, it first asks who's attending.
 */
export function useCheckIn(id: string) {
  const router = useRouter()
  const { data: booking } = useShopBooking(id)
  const { checkIn } = useShopBookingDay()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const closeAll = useDrawerStore((state) => state.closeAllDrawers)

  const send = useCallback(
    (proof: CheckInProof, fail: (error: unknown) => void, attendeeKey?: string) =>
      checkIn.mutate(
        { id, proof, attendeeKey },
        {
          onSuccess: () => {
            closeAll()
            showNotificationToast({ message: 'Checked in', mode: 'success' })
            router.replace(`/bookings/${id}`)
          },
          onError: (error) => {
            closeAll()
            fail(error)
          },
        },
      ),
    [checkIn, closeAll, id, router],
  )

  const start = useCallback(
    (proof: CheckInProof, fail: (error: unknown) => void) => {
      const choices = booking?.attendees
      if (!choices?.length) {
        send(proof, fail)
        return
      }
      openDrawer({
        type: 'booking-attendee',
        props: {
          booking: booking as ShopBooking,
          onPick: (key: string) => send(proof, fail, key),
        },
      })
    },
    [booking, openDrawer, send],
  )

  return { booking, start, pending: checkIn.isPending }
}
