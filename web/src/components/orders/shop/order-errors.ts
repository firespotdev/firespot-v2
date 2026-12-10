interface ApiErrorBody {
  message?: string | string[]
  triesLeft?: number
  lockedUntil?: string
}

/** The API's error body, if the request reached it. */
export const apiErrorBody = (error: unknown): ApiErrorBody | undefined =>
  (error as { response?: { data?: ApiErrorBody } })?.response?.data

/** The API's own message, or a plain fallback. */
export function orderErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Try again.',
): string {
  const message = apiErrorBody(error)?.message
  if (Array.isArray(message)) return message[0] ?? fallback
  return message || fallback
}
