'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Socket } from 'socket.io-client'
import { bookingKey, shopBookingKey } from './hooks'

/** Keeps open bookings and both booking lists current as they change. */
export function useBookingLiveUpdates(socket: Socket | null) {
  const client = useQueryClient()

  useEffect(() => {
    if (!socket) return
    const handleUpdate = (event: { id?: string }) => {
      void client.invalidateQueries({ queryKey: ['shop-bookings'] })
      void client.invalidateQueries({ queryKey: ['my-bookings'] })
      if (!event?.id) return
      void client.invalidateQueries({ queryKey: shopBookingKey(event.id) })
      void client.invalidateQueries({ queryKey: bookingKey(event.id) })
    }
    socket.on('booking.updated', handleUpdate)
    return () => {
      socket.off('booking.updated', handleUpdate)
    }
  }, [socket, client])
}
