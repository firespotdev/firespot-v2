import type { ReactNode } from 'react'
import { BoxArrowUpIcon, MapPinIcon } from '@phosphor-icons/react'
import { ActionList, ActionListItem } from '@/components/ui'
import { cn, formatCurrency } from '@/lib/utils'
import type { OrderSettings } from '@/services/orders'

const Badge = ({
  children,
  className,
}: {
  children: ReactNode
  className: string
}) => (
  <span
    className={cn(
      'rounded-[4px] p-1 text-[10px] leading-2 font-bold text-white',
      className,
    )}
  >
    {children}
  </span>
)

const RowIcon = ({ children }: { children: ReactNode }) => (
  <span className="-mr-1 flex size-8 items-center justify-center">
    {children}
  </span>
)

const Title = ({ children }: { children: ReactNode }) => (
  <span className="text-[14px] leading-5 font-bold text-[#0F172A]">
    {children}
  </span>
)

const Caption = ({ children }: { children: ReactNode }) => (
  <span className="text-[12px] leading-4 font-medium text-[#64748B]">
    {children}
  </span>
)

const ROW = 'h-14 px-3 py-2.5'

/** What the customer can choose at checkout, given the switches above. */
export function FulfilmentOptionRows({
  settings,
  onOpen,
}: {
  settings: Pick<
    OrderSettings,
    'storePickup' | 'selfDelivery' | 'courierDelivery' | 'deliveryAreas'
  >
  onOpen: (href: string) => void
}) {
  return (
    <ActionList className="border border-[#F1F1F1] shadow-[0px_4px_8px_0px_#0000000A]">
      {settings.storePickup && (
        <ActionListItem
          className={ROW}
          icon={
            <RowIcon>
              <BoxArrowUpIcon
                size={24}
                weight="fill"
                color="#33A061"
                className="size-6"
              />
            </RowIcon>
          }
          title={
            <span className="text-[14px] leading-5 font-bold text-black">
              Your shop branches
            </span>
          }
          subtitle={<Caption>Pickup</Caption>}
          badge={<Badge className="bg-[#24C166]">FREE</Badge>}
          trailing={null}
          onClick={() => onOpen('/settings/fulfillment/pickup-locations')}
        />
      )}
      {settings.selfDelivery &&
        settings.deliveryAreas.map((area) => (
          <ActionListItem
            key={area.id}
            className={ROW}
            icon={
              <RowIcon>
                <MapPinIcon
                  size={24}
                  weight="fill"
                  color="#0075FF"
                  className="size-6"
                />
              </RowIcon>
            }
            title={<Title>{area.name}</Title>}
            subtitle={<Caption>Delivery</Caption>}
            badge={
              <span className="text-[14px] leading-5 font-bold text-[#9CA3AF] underline underline-offset-4">
                {area.fee === null
                  ? 'Not offered'
                  : `NGN ${formatCurrency(area.fee)}`}
              </span>
            }
            onClick={() =>
              onOpen(
                `/settings/fulfillment/delivery/area?id=${encodeURIComponent(area.id)}`,
              )
            }
          />
        ))}
      {settings.courierDelivery && (
        <ActionListItem
          as="div"
          className={cn(ROW, 'hover:bg-transparent active:bg-transparent')}
          icon={
            <RowIcon>
              <MapPinIcon
                size={24}
                weight="fill"
                color="#FF3B30"
                className="size-6"
              />
            </RowIcon>
          }
          title={<Title>Courier (Terminal Africa)</Title>}
          subtitle={<Caption>Delivery</Caption>}
          badge={
            <Badge className="bg-linear-to-r from-[#FB5012] to-[#D72483]">
              ENABLED
            </Badge>
          }
          trailing={null}
        />
      )}
    </ActionList>
  )
}
