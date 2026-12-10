/**
 * The customer's order QR holds a Firespot link:
 *   <site>/orders/<orderId>/hand-over?code=<token>
 * A phone camera opens it on the hand-over screen; the in-app scanner reads
 * the same link. The API checks the code, so the site part isn't trusted here.
 */
export interface ScannedHandover {
  orderId: string
  token: string
}

const TOKEN = /^[A-Za-z0-9_-]{16,100}$/
const PATH = /^\/orders\/([a-f0-9]{24})\/hand-over\/?$/

/** The order and code from a scanned QR, or null if it isn't an order QR. */
export function readHandoverQr(raw: string): ScannedHandover | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  const orderId = PATH.exec(url.pathname)?.[1]
  const token = url.searchParams.get('code')
  if (!orderId || !token || !TOKEN.test(token)) return null
  return { orderId, token }
}

/** The code from the page's own ?code=, when it looks like one. */
export const codeFromLink = (value: string | null): string | null =>
  value && TOKEN.test(value) ? value : null
