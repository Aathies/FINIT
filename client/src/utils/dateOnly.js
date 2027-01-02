const DEFAULT_TIMEZONE = 'Asia/Kolkata'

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

export function getDateOnlyInTimezone(
  date = new Date(),
  timeZone = DEFAULT_TIMEZONE,
) {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    timeZone: getEffectiveTimezone(timeZone),
    year: 'numeric',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  const { year, month, day } = values
  return `${year}-${month}-${day}`
}

export function formatDateOnly(value) {
  if (!value) {
    return 'No date'
  }

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00.000Z`))
}

function getInstantForLocalDateTime(dateOnly, time, timeZone) {
  if (
    typeof dateOnly !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ||
    typeof time !== 'string' ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
  ) {
    return null
  }

  const [year, month, day] = dateOnly.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute)
  const normalizedDate = new Date(wallClockAsUtc)
  if (
    normalizedDate.getUTCFullYear() !== year ||
    normalizedDate.getUTCMonth() !== month - 1 ||
    normalizedDate.getUTCDate() !== day
  ) {
    return null
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  })
  let instant = wallClockAsUtc

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(instant))
        .map(({ type, value: partValue }) => [type, partValue]),
    )
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    )
    const adjustedInstant = wallClockAsUtc - (localAsUtc - instant)
    if (adjustedInstant === instant) {
      break
    }
    instant = adjustedInstant
  }

  return new Date(instant)
}

export function formatTimezoneIndicator(
  timezone,
  dateOnly,
  time = '12:00',
) {
  const effectiveTimezone = getEffectiveTimezone(timezone)
  const instant =
    getInstantForLocalDateTime(dateOnly, time, effectiveTimezone) || new Date()
  const zoneName = new Intl.DateTimeFormat('en-IN', {
    timeZone: effectiveTimezone,
    timeZoneName: 'short',
  })
    .formatToParts(instant)
    .find(({ type }) => type === 'timeZoneName')?.value
  const offsetName = new Intl.DateTimeFormat('en-IN', {
    timeZone: effectiveTimezone,
    timeZoneName: 'longOffset',
  })
    .formatToParts(instant)
    .find(({ type }) => type === 'timeZoneName')?.value
  const displayName =
    zoneName && !/^(?:GMT|UTC)(?:[+-]|$)/.test(zoneName)
      ? zoneName
      : effectiveTimezone
  const offset =
    offsetName === 'GMT' || offsetName === 'UTC'
      ? 'UTC+00:00'
      : (offsetName || 'GMT').replace(/^GMT/, 'UTC')

  return `${displayName} (${offset})`
}

export function formatReminderTime(
  value,
  timezone = DEFAULT_TIMEZONE,
  dueDate,
) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return null
  }

  const [hour, minute] = value.split(':').map(Number)
  const label = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(1970, 0, 1, hour, minute)))
  return `${label} · ${formatTimezoneIndicator(timezone, dueDate, value)}`
}
