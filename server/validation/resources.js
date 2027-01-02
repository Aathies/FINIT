import mongoose from 'mongoose'
import { HttpError } from '../errors/HttpError.js'

const GOAL_STATUSES = new Set(['active', 'completed', 'archived'])
const TASK_STATUSES = new Set(['pending', 'completed'])
const TASK_PRIORITIES = new Set(['low', 'medium', 'high'])

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key)
}

export function requireObjectBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'INVALID_BODY', 'Request body must be a JSON object.')
  }
  return body
}

export function requireObjectId(value, field = 'id') {
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) {
    throw new HttpError(400, 'INVALID_ID', `${field} must be a valid ID.`)
  }
  return value
}

function parseTitle(value, field, maximumLength) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_TITLE', `${field} is required.`)
  }

  const title = value.trim()
  if (!title || title.length > maximumLength) {
    throw new HttpError(
      400,
      'INVALID_TITLE',
      `${field} must be between 1 and ${maximumLength} characters.`,
    )
  }
  return title
}

function parseDescription(value, field = 'description') {
  if (typeof value !== 'string' || value.length > 2000) {
    throw new HttpError(
      400,
      'INVALID_DESCRIPTION',
      `${field} must be a string no longer than 2000 characters.`,
    )
  }
  return value.trim()
}

export function parseDateOnly(value, field) {
  if (value === null) {
    return null
  }

  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'INVALID_DATE', `${field} must use YYYY-MM-DD format.`)
  }

  const [year, month, day] = value.split('-').map(Number)
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ]

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
    throw new HttpError(400, 'INVALID_DATE', `${field} must be a real calendar date.`)
  }

  return value
}

function parseEnum(value, allowedValues, field) {
  if (typeof value !== 'string' || !allowedValues.has(value)) {
    throw new HttpError(400, `INVALID_${field.toUpperCase()}`, `${field} is invalid.`)
  }
  return value
}

function rejectUnknownFields(body, allowedFields) {
  const unknownField = Object.keys(body).find((field) => !allowedFields.has(field))
  if (unknownField) {
    throw new HttpError(400, 'INVALID_FIELD', `${unknownField} cannot be changed.`)
  }
}

export function parseGoalFields(body, { current, creating = false } = {}) {
  requireObjectBody(body)
  rejectUnknownFields(body, new Set(['title', 'description', 'startDate', 'targetDate', 'status']))

  const updates = {}
  if (creating || hasOwn(body, 'title')) {
    updates.title = parseTitle(body.title, 'Title', 120)
  }
  if (hasOwn(body, 'description')) {
    updates.description = parseDescription(body.description)
  }
  if (hasOwn(body, 'startDate')) {
    updates.startDate = parseDateOnly(body.startDate, 'Start date')
  }
  if (hasOwn(body, 'targetDate')) {
    updates.targetDate = parseDateOnly(body.targetDate, 'Target date')
  }
  if (hasOwn(body, 'status')) {
    updates.status = parseEnum(body.status, GOAL_STATUSES, 'status')
  }

  const startDate = hasOwn(updates, 'startDate') ? updates.startDate : current?.startDate
  const targetDate = hasOwn(updates, 'targetDate') ? updates.targetDate : current?.targetDate
  if (startDate && targetDate && startDate > targetDate) {
    throw new HttpError(
      400,
      'INVALID_DATE_RANGE',
      'Start date must be on or before the target date.',
    )
  }

  return updates
}

export function parseTaskFields(body, { creating = false, current } = {}) {
  requireObjectBody(body)
  rejectUnknownFields(
    body,
    new Set([
      'title',
      'description',
      'dueDate',
      'reminderTime',
      'priority',
      'status',
      'goalId',
    ]),
  )

  const updates = {}
  if (creating || hasOwn(body, 'title')) {
    updates.title = parseTitle(body.title, 'Title', 160)
  }
  if (hasOwn(body, 'description')) {
    updates.description = parseDescription(body.description)
  }
  if (hasOwn(body, 'dueDate')) {
    updates.dueDate = parseDateOnly(body.dueDate, 'Due date')
  }
  if (hasOwn(body, 'reminderTime')) {
    if (body.reminderTime === null) {
      updates.reminderTime = null
    } else if (
      typeof body.reminderTime === 'string' &&
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.reminderTime)
    ) {
      updates.reminderTime = body.reminderTime
    } else {
      throw new HttpError(
        400,
        'INVALID_REMINDER_TIME',
        'Reminder time must use 24-hour HH:mm format or be null.',
      )
    }
  }
  if (hasOwn(body, 'priority')) {
    updates.priority = parseEnum(body.priority, TASK_PRIORITIES, 'priority')
  }
  if (hasOwn(body, 'status')) {
    updates.status = parseEnum(body.status, TASK_STATUSES, 'status')
  }
  if (hasOwn(body, 'goalId')) {
    updates.goalId =
      body.goalId === null ? null : requireObjectId(body.goalId, 'Goal ID')
  }

  const dueDate = hasOwn(updates, 'dueDate')
    ? updates.dueDate
    : current?.dueDate
  const reminderTime = hasOwn(updates, 'reminderTime')
    ? updates.reminderTime
    : current?.reminderTime
  if (reminderTime && !dueDate) {
    throw new HttpError(
      400,
      'REMINDER_REQUIRES_DUE_DATE',
      'A due date is required to schedule a task reminder.',
    )
  }

  return updates
}

export function escapeSearchTerm(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
