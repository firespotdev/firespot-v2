import { MerchantAvatar } from '@/components/layout'
import { cn } from '@/lib/utils'

/** A grey label over a white card, the layout of every details section. */
export function OrderSection({
  title,
  children,
  bare,
}: {
  title: string
  children: React.ReactNode
  /** Leave the card off, for sections holding several cards. */
  bare?: boolean
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[12px] leading-4 font-medium text-black/50">{title}</h2>
      {bare ? children : <OrderCard>{children}</OrderCard>}
    </section>
  )
}

export function OrderCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-[#F1F1F1] bg-white shadow-[0_4px_8px_0_#0000000A]">
      {children}
    </div>
  )
}

/** Blue 36px circle holding a white icon: Truck, Storefront, Barcode. */
export function BlueIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0075FF] text-white [&>svg]:size-5">
      {children}
    </span>
  )
}

/** A 36px avatar inside the orange-to-pink ring. */
export function RingAvatar({ name, src }: { name: string; src?: string }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-[#FB5012] to-[#D72483] p-[1.5px]">
      <span className="flex size-full items-center justify-center rounded-full bg-white">
        <MerchantAvatar alt={name} profilePhotoUrl={src} size={30} />
      </span>
    </span>
  )
}

/** The grey 36px round chat and call buttons. */
export function RoundIconLink({
  href,
  label,
  children,
  className,
}: {
  href: string
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <a
      href={href}
      aria-label={label}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-3xl border border-[#EBEBEB] bg-[#F1F1F1] text-black [&>svg]:size-5',
        className,
      )}
    >
      {children}
    </a>
  )
}

/** A label/value row: grey 14px label, dark value. */
export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-8 text-[14px] leading-5 font-medium">
      <span className="text-[#6B7280]">{label}</span>
      <span className="min-w-0 truncate text-right text-[#111827]">{children}</span>
    </div>
  )
}

/** The small grey pill on cards: VIEW, SCAN. */
export const PILL_CLASS =
  'shrink-0 rounded-[20px] bg-[#F1F1F1] px-3.5 py-2.5 text-[10px] leading-3.5 font-bold tracking-[1px] text-black'

/** "Dispatch rider >" style value that opens something. */
export const LINK_VALUE_CLASS =
  'h-auto gap-0.5 p-0 text-[14px] leading-5 font-medium text-[#111827] underline underline-offset-2 hover:bg-transparent [&>svg]:size-4'
