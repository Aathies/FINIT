import { createHash } from 'node:crypto'
import { parseDateOnly } from '../validation/resources.js'

function escapeIcsText(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/([,;])/g, '\\$1')
}

function foldLine(line) {
  const folded = []
  let segment = ''
  let byteLength = 0

  for (const character of line) {
    const characterBytes = Buffer.byteLength(character, 'utf8')
    if (byteLength + characterBytes > 75) {
      folded.push(segment)
      segment = ` ${character}`
      byteLength = 1 + characterBytes
    } else {
      segment += character
      byteLength += characterBytes
    }
  }

  folded.push(segment)
  return folded.join('\r\n')
}

function addOneDay(dateOnly) {
  const [year, month, day] = dateOnly.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1))
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '')
}

function formatDate(dateOnly, label) {
  return parseDateOnly(dateOnly, label).replace(/-/g, '')
}

function createUid(ownerId, kind, recordId) {
  const digest = createHash('sha256')
    .update(`${ownerId}:${kind}:${recordId}`)
    .digest('hex')
  return `${digest}@finit.app`
}

function createEventLines({ description, date, kind, ownerId, recordId, summary, stamp }) {
  const formattedDate = formatDate(date, 'Calendar event date')
  const lines = [
    'BEGIN:VEVENT',
    `UID:${createUid(ownerId, kind, recordId)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${formattedDate}`,
    `DTEND;VALUE=DATE:${addOneDay(date)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
  ]

  if (description) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`)
  }

  lines.push('STATUS:CONFIRMED', 'END:VEVENT')
  return lines
}

export function buildCalendar({ goals, ownerId, tasks, timezone, now = new Date() }) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FINIT//TaskPilot Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:FINIT Tasks and Goals',
    `X-WR-TIMEZONE:${timezone}`,
  ]

  for (const task of tasks) {
    if (!task.dueDate) {
      continue
    }
    const details = [
      task.description,
      `Task status: ${task.status || 'pending'}`,
      task.goalTitle ? `Goal: ${task.goalTitle}` : '',
    ].filter(Boolean)
    lines.push(
      ...createEventLines({
        description: details.join('\n'),
        date: task.dueDate,
        kind: 'task',
        ownerId,
        recordId: task._id,
        summary: task.title,
        stamp,
      }),
    )
  }

  for (const goal of goals) {
    if (!goal.targetDate) {
      continue
    }
    lines.push(
      ...createEventLines({
        description: goal.description,
        date: goal.targetDate,
        kind: 'goal',
        ownerId,
        recordId: goal._id,
        summary: `Goal deadline: ${goal.title}`,
        stamp,
      }),
    )
  }

  lines.push('END:VCALENDAR')
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}
