'use client'

import { Fragment, useEffect, useLayoutEffect, useRef } from 'react'
import { Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { ChatMessage } from '@/services/chats'
import { ChatBubble } from './chat-bubble'
import { dayLabel } from './chat-time'

const NEAR_BOTTOM_PX = 120

const dayOf = (value: string) => new Date(value).toDateString()

/**
 * The scrolling conversation, oldest at the top. It opens at the newest
 * message, follows new ones while you're at the bottom, and loads older
 * messages when you scroll up to the top without jumping.
 */
export function ChatMessages({
  messages,
  myId,
  intro,
  hasOlder,
  loadingOlder,
  onLoadOlder,
}: {
  messages: ChatMessage[]
  myId?: string
  intro: React.ReactNode
  hasOlder: boolean
  loadingOlder: boolean
  onLoadOlder: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const heightBeforeOlder = useRef<number | null>(null)
  const nearBottom = useRef(true)
  const oldestId = messages[0]?._id
  const newest = messages.at(-1)

  // Keep the reading position when older messages are added above.
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    if (!scroller || heightBeforeOlder.current === null) return
    scroller.scrollTop += scroller.scrollHeight - heightBeforeOlder.current
    heightBeforeOlder.current = null
  }, [oldestId])

  // Open at the newest message, and follow new ones you'd want to see.
  useLayoutEffect(() => {
    const scroller = scrollRef.current
    if (!scroller || !newest) return
    if (nearBottom.current || newest.senderId === myId) {
      scroller.scrollTop = scroller.scrollHeight
    }
  }, [newest, myId])

  // Photos load after the first scroll; stay at the bottom while they grow the chat.
  useEffect(() => {
    const scroller = scrollRef.current
    const content = contentRef.current
    if (!scroller || !content) return
    const observer = new ResizeObserver(() => {
      if (nearBottom.current) scroller.scrollTop = scroller.scrollHeight
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const scroller = scrollRef.current
    const top = topRef.current
    if (!scroller || !top || !hasOlder) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || loadingOlder) return
        heightBeforeOlder.current = scroller.scrollHeight
        onLoadOlder()
      },
      { root: scroller },
    )
    observer.observe(top)
    return () => observer.disconnect()
  }, [hasOlder, loadingOlder, onLoadOlder])

  const handleScroll = () => {
    const scroller = scrollRef.current
    if (!scroller) return
    nearBottom.current =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_BOTTOM_PX
  }

  return (
    <div
      ref={scrollRef}
      onScroll={handleScroll}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-4 pb-2"
    >
      <div ref={topRef} aria-hidden className="h-px" />
      {loadingOlder && (
        <div className="flex justify-center py-3">
          <Spinner />
        </div>
      )}
      {/* With nothing sent yet, the intro sits in the middle of the screen. */}
      {!hasOlder && (
        <div className={messages.length === 0 ? 'my-auto' : undefined}>{intro}</div>
      )}

      <div ref={contentRef} className="flex flex-col">
        {messages.map((message, index) => {
          const previous = messages[index - 1]
          const newDay = !previous || dayOf(previous.createdAt) !== dayOf(message.createdAt)
          // Wider gap when the other side starts talking.
          const gap = newDay ? '' : previous.senderId === message.senderId ? 'mt-2' : 'mt-4'
          return (
            <Fragment key={message._id}>
              {newDay && (
                <p className="py-6 text-center text-[10px] leading-[14px] font-bold tracking-[1px] text-[#9CA3AF] uppercase">
                  {dayLabel(message.createdAt)}
                </p>
              )}
              <div className={cn('flex flex-col', gap)}>
                <ChatBubble message={message} mine={message.senderId === myId} />
              </div>
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
