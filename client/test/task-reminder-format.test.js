import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatReminderTime,
  formatTimezoneIndicator,
  getDateOnlyInTimezone,
} from '../src/utils/dateOnly.js'

test('reminder times keep their local wall-clock value and show the timezone offset', () => {
  assert.match(
    formatReminderTime('22:30', 'Asia/Kolkata', '2027-01-02'),
    /^10:30 pm · IST \(UTC\+05:30\)$/i,
  )
  assert.equal(
    formatTimezoneIndicator(
      'America/Los_Angeles',
      '2027-01-02',
      '22:30',
    ),
    'America/Los_Angeles (UTC-08:00)',
  )
})

test('invalid reminder times are omitted and invalid timezones use the fallback', () => {
  assert.equal(formatReminderTime(null, 'UTC'), null)
  assert.match(
    formatReminderTime('08:15', 'Invalid/Timezone', '2027-01-02'),
    /^8:15 am · IST \(UTC\+05:30\)$/i,
  )
  assert.equal(
    getDateOnlyInTimezone(
      new Date('2027-01-02T20:00:00.000Z'),
      'Invalid/Timezone',
    ),
    '2027-01-03',
  )
})
