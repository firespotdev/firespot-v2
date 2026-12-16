'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Socket } from 'socket.io-client'
import { showNewPaymentToast, showNotificationToast } from '@/components/ui'
import { bookingErrorMessage } from '@/components/bookings/customer/api-error'
import { useDrawerStore } from '@/services/drawer'
import {
  ShopBookingsApi,
  shopBookingKey,
  useAcceptBooking,
} from '@/services/bookings'

/** What the API sends a shop when a booking request lands. */
interface RequestAlert {
  id: string
  /** "2 services . Thu 10:00 AM" */
  line: string
  photoUrl?: string
}

/**
 * Bookings / New request alert: a banner over whatever the shop has open.
 * The check accepts; the X opens the decline sheet, which needs a reason.
 */
export function useBookingRequestAlerts(socket: Socket | null) {
  const client = useQueryClient()
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const { mutateAsync: accept } = useAcceptBooking()

  useEffect(() => {
    if (!socket) return

    const acceptRequest = async (id: string) => {
      try {
        await accept(id)
        showNotificationToast({ message: 'Booking accepted', mode: 'success' })
      } catch (error) {
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t accept this booking'),
          mode: 'error',
        })
        throw error
      }
    }

    const declineRequest = async (id: string) => {
      try {
        const booking = await client.fetchQuery({
          queryKey: shopBookingKey(id),
          queryFn: () => ShopBookingsApi.get(id),
        })
        openDrawer({ type: 'booking-decline', props: { booking } })
      } catch (error) {
        showNotificationToast({
          message: bookingErrorMessage(error, 'Couldn’t open this request'),
          mode: 'error',
        })
        throw error
      }
    }

    const handleRequest = (alert: RequestAlert) => {
      if (!alert?.id) return
      showNewPaymentToast({
        message: 'New booking request',
        time: alert.line,
        profilePhotoUrl: alert.photoUrl,
        toastId: `booking-request-${alert.id}`,
        confirmLabel: 'Accept booking request',
        archiveLabel: 'Decline booking request',
        onConfirm: () => acceptRequest(alert.id),
        onArchive: () => declineRequest(alert.id),
      })
    }

    socket.on('booking.requested', handleRequest)
    return () => {
      socket.off('booking.requested', handleRequest)
    }
  }, [socket, client, openDrawer, accept])
}
