export const DEFAULT_TIMEZONE = 'Asia/Kolkata'

export function getEffectiveTimezone(timezone) {
  const requestedTimezone =
    typeof timezone === 'string' && timezone.trim()
      ? timezone.trim()
      : DEFAULT_TIMEZONE

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: requestedTimezone })
    return requestedTimezone
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error
    }
    return DEFAULT_TIMEZONE
  }
}
