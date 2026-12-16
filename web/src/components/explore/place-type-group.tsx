import Image from 'next/image'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { StorefrontIcon } from '@phosphor-icons/react'
import type { PlaceType, PlaceTypeGroup } from '@/services/discovery'

/** Search page filtered to one place type. */
export const placeTypeHref = (name: string) =>
  `/search?placeType=${encodeURIComponent(name)}`

export const spotCountLabel = (count: number) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? 'spot' : 'spots'}`

function PlaceTypeCell({ type }: { type: PlaceType }) {
  return (
    <Link
      href={placeTypeHref(type.name)}
      className="flex min-w-0 items-center gap-2.5 border-b border-[#F1F1F1] px-2.5 py-2.5 odd:border-r active:bg-[#F9FAFB]"
    >
      <span className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-[6px] bg-[#F3F4F6]">
        {type.imageUrl ? (
          <Image
            src={type.imageUrl}
            alt=""
            fill
            sizes="32px"
            className="object-cover"
          />
        ) : (
          <StorefrontIcon
            weight="duotone"
            className="size-4.5 text-[#9CA3AF]"
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold leading-5 -tracking-[0.2px] text-black">
          {type.name}
        </span>
        <span className="block text-xs leading-4 text-[#00000080]">
          {spotCountLabel(type.count)}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-[#0000004D]" />
    </Link>
  )
}

export function PlaceTypeGroupCard({ group }: { group: PlaceTypeGroup }) {
  return (
    <section className="px-3 pt-4">
      <h2 className="mb-2 text-xs font-medium leading-4 text-[#00000080]">
        {group.title}
      </h2>
      <div className="grid grid-cols-2 overflow-hidden rounded-[12px] border border-[#F1F1F1] bg-white [&>*:nth-last-child(-n+2)]:border-b-0">
        {group.types.map((type) => (
          <PlaceTypeCell key={type.name} type={type} />
        ))}
      </div>
    </section>
  )
}

export function PlaceTypeGroupsSkeleton() {
  return (
    <div role="status" aria-label="Loading place types">
      {[6, 8].map((cells, index) => (
        <section key={index} className="px-3 pt-4">
          <span className="mb-2 block h-4 w-24 animate-pulse rounded-full bg-[#E5E7EB]" />
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-[#F1F1F1] bg-[#F1F1F1]">
            {Array.from({ length: cells }, (_, cell) => (
              <span key={cell} className="h-13 animate-pulse bg-white" />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
