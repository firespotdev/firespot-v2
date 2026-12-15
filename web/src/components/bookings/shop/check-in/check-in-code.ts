/**
 * The customer's arrival QR holds a Firespot link:
 *   <site>/bookings/<bookingId>/check-in?code=<token>
 * A phone camera opens it on the check-in page; the in-app scanner reads the
 * same link. The API checks the code, so the site part isn't trusted here.
 */
const TOKEN = /^[A-Za-z0-9_-]{16,100}$/
const PATH = /^\/bookings\/([a-f0-9]{24})\/check-in\/?$/

/** The booking and code from a scanned QR, or null if it isn't a booking QR. */
export function readCheckInQr(raw: string): { id: string; token: string } | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  const id = PATH.exec(url.pathname)?.[1]
  const token = url.searchParams.get('code')
  if (!id || !token || !TOKEN.test(token)) return null
  return { id, token }
}
