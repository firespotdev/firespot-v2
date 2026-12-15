/** A 4xx message meant for the customer, or a fallback. */
export function bookingErrorMessage(error: unknown, fallback: string) {
  const response = (
    error as { response?: { status?: number; data?: { message?: unknown } } }
  )?.response
  const message = response?.data?.message
  return response?.status && response.status < 500 && typeof message === 'string'
    ? message
    : fallback
}

/** True when the API said someone else got the time first. */
export const isTimeTaken = (error: unknown) =>
  (error as { response?: { status?: number } })?.response?.status === 409
