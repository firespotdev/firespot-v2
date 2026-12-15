/** "4 hrs", "1 hr 30 min", "45 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const hourText = hours ? `${hours} hr${hours === 1 ? '' : 's'}` : ''
  const minuteText = rest ? `${rest} min` : ''
  return [hourText, minuteText].filter(Boolean).join(' ') || '0 min'
}

const LAGOS = 'Africa/Lagos'

/** "10:00 AM" in the shop's time zone. */
export const formatSlotTime = (at: string, timeZone = LAGOS) =>
  new Date(at).toLocaleTimeString('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  })

/** "Thu 19 Nov, 10:00 AM". */
export const formatSlotDay = (at: string, timeZone = LAGOS) =>
  `${new Date(at).toLocaleDateString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })}, ${formatSlotTime(at, timeZone)}`

/** "Thursday 19 November 2026" for a YYYY-MM-DD date. */
export const formatLongDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/** Today in the shop's time zone, YYYY-MM-DD. */
export const todayIn = (timeZone = LAGOS) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

/** A YYYY-MM-DD date some days later. */
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)

/** What the deposit comes to, the way the API works it out. */
export function depositFor(
  services: Array<{ price: number; depositAmount: number | null }>,
  rule?: { amount: number; depositType: 'FIXED' | 'PERCENTAGE' },
): number {
  const total = services.reduce((sum, service) => sum + service.price, 0)
  const ruled = services.filter((service) => service.depositAmount == null)
  const own = services.reduce(
    (sum, service) => sum + (service.depositAmount ?? 0),
    0,
  )
  const shop =
    rule && ruled.length > 0 && rule.amount > 0
      ? rule.depositType === 'FIXED'
        ? rule.amount
        : (ruled.reduce((sum, service) => sum + service.price, 0) *
            rule.amount) /
          100
      : 0
  return Math.min(total, Math.round(own + shop))
}

/** "NGN 30,000.00". */
export const naira = (value: number) =>
  `NGN ${new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`
