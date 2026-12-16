'use client'

import Link from 'next/link'
import { Bookmark, Search } from 'lucide-react'
import { ScanIcon } from '@phosphor-icons/react'
import { BackButton, Button } from '@/components/ui'
import {
  PlaceTypeGroupCard,
  PlaceTypeGroupsSkeleton,
} from '@/components/explore'
import { usePlaceTypes } from '@/services/discovery'
import { useCurrentLocation } from '@/services/users'
import { useSafeBack } from '@/hooks/use-safe-back'

export default function ExplorePage() {
  const handleBack = useSafeBack('/home')
  const placeTypes = usePlaceTypes()
  const locationLabel = useCurrentLocation().data?.location?.label
  const area = locationLabel?.split(',')[0]?.trim()

  return (
    <div className="min-h-dvh bg-[#F4F6F8]">
      <div className="mx-auto w-full max-w-125 pb-28">
        <header className="grid h-13 grid-cols-[2.25rem_1fr_2.25rem] items-center bg-white px-3">
          <BackButton onClick={handleBack} iconSize={24} />
          <div className="min-w-0 text-center">
            <h1 className="text-base leading-5 font-bold -tracking-[0.4px] text-black">
              <span className="font-medium text-[#F23F4F]">Explore</span>{' '}
              Services
            </h1>
            {locationLabel && (
              <p className="truncate text-xs leading-4 text-[#00000066]">
                {locationLabel}
              </p>
            )}
          </div>
          <Link
            href="/saved"
            aria-label="Saved"
            className="grid size-9 place-items-center"
          >
            <Bookmark className="size-6 text-black" strokeWidth={2} />
          </Link>
        </header>

        <div className="relative bg-white px-3 pb-3">
          <Link
            href="/search?type=shops"
            className="flex h-9 w-full items-center gap-2 rounded-full border border-[#F1F1F1] bg-[#F3F4F6] pr-11 pl-4"
          >
            <Search className="size-4 text-[#00000033]" />
            <span className="truncate text-sm text-[#00000066]">
              Search services {area ? `in ${area}` : 'near you'}
            </span>
          </Link>
          <Link
            href="/"
            aria-label="Scan QR code"
            className="absolute top-0 right-5 grid size-9 place-items-center"
          >
            <ScanIcon className="size-4 text-[#00000066]" />
          </Link>
        </div>

        {placeTypes.isLoading ? (
          <PlaceTypeGroupsSkeleton />
        ) : placeTypes.isError || !placeTypes.data ? (
          <div className="px-8 pt-16 text-center">
            <p className="text-sm font-medium text-[#00000080]">
              Places could not load right now.
            </p>
            <Button
              type="button"
              onClick={() => void placeTypes.refetch()}
              className="mx-auto mt-3 w-fit px-6"
            >
              Retry
            </Button>
          </div>
        ) : (
          placeTypes.data.groups.map((group) => (
            <PlaceTypeGroupCard key={group.title} group={group} />
          ))
        )}
      </div>
    </div>
  )
}
