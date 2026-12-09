'use client'

import { useDeferredValue, useState } from 'react'
import { MagnifyingGlassIcon } from '@phosphor-icons/react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Input, LoaderCircle } from '@/components/ui'
import { useChats, type ChatSide } from '@/services/chats'
import { ChatListRow } from './chat-list-row'

/**
 * The Chats tab. Customers see their shops; a shop sees its customers.
 * `basePath` is where this side's chats live (/chats or /messages).
 */
export function ChatListScreen({
  side,
  basePath,
  logoSrc,
}: {
  side: ChatSide
  basePath: string
  logoSrc?: string
}) {
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim())
  const { data: chats, isLoading, isError } = useChats(side, query)

  return (
    <div className="min-h-dvh bg-linear-to-b from-white to-[#F4F6F8] font-satoshi">
      <div className="mx-auto flex min-h-dvh max-w-125 flex-col pb-24">
        <PageHeader
          title=""
          logoSrc={logoSrc}
          className="bg-transparent"
          rightSlot={<span className="h-9 w-9" aria-hidden />}
        />
        <h1 className="px-3 pt-0.5 text-[32px] leading-tight font-bold text-black">Chats</h1>

        <div className="relative mx-3 mt-3">
          <MagnifyingGlassIcon
            size={16}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8E8E93]"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or phone number"
            aria-label="Search chats"
            className="h-[37px] rounded-full border-[#E5E7EB] bg-[#EFF0F2] pl-9 text-[15px] shadow-none placeholder:text-[#8E8E93] md:text-[15px]"
          />
        </div>

        <div className="mt-2.5 flex flex-1 flex-col">
          {isLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <LoaderCircle innerBg="#F9FAFB" />
            </div>
          ) : isError ? (
            <p className="py-12 text-center text-[14px] font-medium text-[#6B7280]">
              Couldn&apos;t load your chats. Try again.
            </p>
          ) : chats && chats.length > 0 ? (
            chats.map((chat) => (
              <ChatListRow
                key={chat._id}
                chat={chat}
                href={`${basePath}/view?chatId=${chat._id}`}
              />
            ))
          ) : query ? (
            <p className="py-12 text-center text-[14px] font-medium text-[#6B7280]">
              No chats match &ldquo;{query}&rdquo;
            </p>
          ) : (
            <p className="px-8 py-12 text-center text-[14px] font-medium text-[#6B7280]">
              {side === 'customer'
                ? 'No chats yet. Message a shop from one of its posts and it shows up here.'
                : 'No chats yet. When customers message your shop, they show up here.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
