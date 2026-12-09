'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Socket } from 'socket.io-client'
import type { ChatMessage } from './chatsApi'
import { addMessageToCache, chatsListKey } from './cache'

/** Keeps open chats and both chat lists current as messages arrive. */
export function useChatLiveUpdates(socket: Socket | null) {
  const client = useQueryClient()

  useEffect(() => {
    if (!socket) return
    const refreshLists = () =>
      void client.invalidateQueries({ queryKey: chatsListKey })
    const handleMessage = (message: ChatMessage) => {
      addMessageToCache(client, message)
      refreshLists()
    }
    socket.on('chat.message', handleMessage)
    socket.on('chat.read', refreshLists)
    socket.on('chat.archived', refreshLists)
    return () => {
      socket.off('chat.message', handleMessage)
      socket.off('chat.read', refreshLists)
      socket.off('chat.archived', refreshLists)
    }
  }, [socket, client])
}
