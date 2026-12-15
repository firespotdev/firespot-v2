import { format } from 'date-fns'
import type { TimelineStep } from '@/components/orders/shop/order-timeline-section'
import { formatSlotTime, type Booking } from '@/services/bookings'
import {
  dayAt,
  deadlineLabel,
  isClosed,
  money,
  serviceCount,
  stamp,
} from '../booking-format'
import { DECLINE_REASONS } from './booking-copy'

/** "Mon 10:40 AM", for who answered and when. */
const shortStamp = (at?: string | null) => (at ? format(new Date(at), 'EEE h:mm a') : '')

const reasonLabel = (booking: Booking) =>
  DECLINE_REASONS.find((reason) => reason.value === booking.declineReason)?.label ?? ''

/**
 * The booking's timeline, worded for the shop or the customer as the Figma
 * booking details show it. `who` is the customer's first name, for the shop.
 */
export function bookingSteps(
  booking: Booking,
  side: 'shop' | 'customer' = 'shop',
  who = 'The customer',
): TimelineStep[] {
  const shop = side === 'shop'
  const paid = Boolean(booking.depositPaidAt) && booking.deposit > 0
  const steps: TimelineStep[] = [
    {
      title: 'Booking requested',
      detail: stamp(booking.requestedAt),
      aside: serviceCount(booking.services.length),
      done: true,
    },
  ]
  if (paid) {
    steps.push({
      title: `Deposit paid ${money(booking.deposit)}`,
      detail: stamp(booking.depositPaidAt),
      done: true,
    })
  }
  if (booking.suggestedAt) {
    steps.push({
      title: 'New time suggested',
      detail: `${shop ? 'By you' : 'By the shop'} · ${shortStamp(booking.suggestedAt)}`,
      done: true,
    })
  }
  steps.push(...answerSteps(booking, shop, who))
  if (isClosed(booking)) {
    if (paid) {
      steps.push({
        title: shop ? 'Deposit refunded' : 'Refund sent',
        detail: `${money(booking.deposit)} back to ${shop ? 'their' : 'your'} bank`,
        done: true,
      })
    }
    steps.push(
      shop
        ? { title: 'Booking closed', detail: 'Nothing more to do', done: true }
        : { title: 'Closed', detail: 'Nothing more to pay', done: true },
    )
    return steps
  }
  return [
    ...steps,
    { title: 'Reminders', detail: '24 hrs and 2 hrs before', done: false },
    {
      title: 'Check in',
      detail: shop ? 'Scan their QR' : 'Show your QR when you arrive',
      done: false,
    },
    {
      title: 'Done · balance paid',
      detail: `${money(booking.balance)} at the end`,
      done: false,
    },
  ]
}

/** Where the answer stands: waiting, accepted, declined or expired. */
function answerSteps(booking: Booking, shop: boolean, who: string): TimelineStep[] {
  switch (booking.status) {
    case 'requested':
      return [
        shop
          ? {
              title: 'Accept request',
              detail: `Respond by ${deadlineLabel(booking.respondBy)}`,
              done: false,
            }
          : {
              title: 'Shop accepts',
              detail: `By ${deadlineLabel(booking.respondBy)}`,
              done: false,
            },
      ]
    case 'suggested':
      return [
        {
          title: shop ? `${who} answers` : 'You answer',
          detail: `By ${deadlineLabel(booking.answerBy)}`,
          done: false,
        },
      ]
    case 'confirmed':
      return [
        booking.suggestedAt
          ? {
              title: shop ? `${who} confirmed` : 'You confirmed',
              detail: dayAt(booking.startsAt),
              done: true,
            }
          : {
              title: 'Accepted',
              detail: `${shop ? 'By you' : 'By the shop'} · ${shortStamp(booking.confirmedAt)}`,
              done: true,
            },
      ]
    case 'declined':
      if (booking.closedBy === 'customer') {
        return [
          {
            title: shop ? `${who} turned down the new time` : 'You turned down the new time',
            detail: stamp(booking.closedAt),
            done: true,
          },
        ]
      }
      return [
        {
          title: shop ? 'Declined by you' : 'Declined by the shop',
          detail: reasonLabel(booking) || stamp(booking.closedAt),
          done: true,
        },
      ]
    case 'unanswered':
      return [
        booking.closedBy === 'customer'
          ? {
              title: 'New time not answered',
              detail: `Not answered by ${formatSlotTime(booking.answerBy ?? booking.closedAt ?? booking.startsAt)}`,
              done: true,
            }
          : {
              title: 'Request expired',
              detail: `Not answered by ${formatSlotTime(booking.respondBy ?? booking.closedAt ?? booking.startsAt)}`,
              done: true,
            },
      ]
    default:
      return []
  }
}
