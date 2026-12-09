import { format, isToday, isYesterday } from 'date-fns'

/** The chat list's time: 11:30 PM today, then Yesterday, then 12 Mar. */
export function listTime(value: string) {
  const date = new Date(value)
  if (isToday(date)) return format(date, 'h:mm a')
  if (isYesterday(date)) return 'Yesterday'
  return format(date, 'd MMM')
}

/** The divider between days in a chat: TODAY, YESTERDAY, 12 MAR 2026. */
export function dayLabel(value: string) {
  const date = new Date(value)
  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'
  return format(date, 'd MMM yyyy')
}

export const messageTime = (value: string) => format(new Date(value), 'h:mm a')

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
