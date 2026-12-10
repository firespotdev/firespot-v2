/**
 * Shares text through the phone's share sheet, or copies it where there is
 * none. Cancelling the sheet copies nothing.
 */
export async function shareOrCopy(
  text: string,
): Promise<'shared' | 'copied' | 'cancelled'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  await navigator.clipboard.writeText(text)
  return 'copied'
}
