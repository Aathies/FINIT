import assert from 'node:assert/strict'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { signSessionToken, SESSION_COOKIE_NAME } from '../config/session.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { createCalendarRouter } from '../routes/calendar.js'
import { buildCalendar } from '../services/calendarExport.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import User from '../models/User.js'

function query(resolve) {
  return {
    sort() {
      return this
    },
    select() {
      return this
    },
    lean() {
      return Promise.resolve(resolve())
    },
  }
}

function matches(document, filter) {
  return Object.entries(filter).every(([field, expected]) => {
    const actual = document[field]
    if (expected && typeof expected === 'object' && '$type' in expected) {
      return expected.$type === 'string' && typeof actual === 'string'
    }
    return String(actual) === String(expected)
  })
}

test('calendar export uses all-day dates, escapes text, and folds UTF-8 lines', () => {
  const taskId = '64b000000000000000000001'
  const calendar = buildCalendar({
    goals: [],
    ownerId: '64b000000000000000000002',
    tasks: [
      {
        _id: taskId,
        title: 'A, B; C\\D\nNext',
        description: 'Plan, then review',
        dueDate: '2024-02-29',
        status: 'pending',
      },
      {
        _id: '64b000000000000000000004',
        title: 'A longer multilingual event',
        description: '目标'.repeat(40),
        dueDate: '2024-03-01',
        status: 'pending',
      },
      { _id: '64b000000000000000000003', title: 'Undated task', dueDate: null },
    ],
    timezone: 'Asia/Kolkata',
    now: new Date('2026-01-02T03:04:05.000Z'),
  })

  assert.match(calendar, /X-WR-TIMEZONE:Asia\/Kolkata/)
  assert.match(calendar, /DTSTART;VALUE=DATE:20240229/)
  assert.match(calendar, /DTEND;VALUE=DATE:20240301/)
  assert.match(calendar, /SUMMARY:A\\, B\\; C\\\\D\\nNext/)
  assert.match(calendar, /DESCRIPTION:Plan\\, then review/)
  assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 2)
  assert.ok(calendar.split('\r\n').some((line) => line.startsWith(' ')))
  assert.ok(!calendar.includes(taskId))
  for (const line of calendar.split('\r\n').filter(Boolean)) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `line exceeds 75 octets: ${line}`)
  }
})

test('calendar export is authenticated and limited to owned tasks and goals', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: 'calendar-export-test-secret-that-is-long-enough',
    nodeEnv: 'development',
  }
  const ownerId = new mongoose.Types.ObjectId()
  const otherOwnerId = new mongoose.Types.ObjectId()
  const goalId = new mongoose.Types.ObjectId()
  const otherGoalId = new mongoose.Types.ObjectId()
  const goals = [
    {
      _id: goalId,
      owner: ownerId,
      title: 'Ship FINIT',
      description: 'Finish the release',
      targetDate: '2026-10-31',
    },
    {
      _id: otherGoalId,
      owner: otherOwnerId,
      title: 'Private goal',
      targetDate: '2026-11-01',
    },
  ]
  const tasks = [
    {
      _id: new mongoose.Types.ObjectId(),
      owner: ownerId,
      goalId,
      title: 'Write tests',
      description: 'Cover calendar export',
      dueDate: '2026-10-30',
      status: 'pending',
    },
    {
      _id: new mongoose.Types.ObjectId(),
      owner: ownerId,
      goalId: null,
      title: 'Undated personal task',
      dueDate: null,
      status: 'pending',
    },
    {
      _id: new mongoose.Types.ObjectId(),
      owner: otherOwnerId,
      goalId: otherGoalId,
      title: 'Foreign task',
      dueDate: '2026-11-02',
      status: 'pending',
    },
  ]
  const originals = {
    goalFind: Goal.find,
    goalFindOne: Goal.findOne,
    taskFind: Task.find,
    userFindById: User.findById,
  }
  Goal.find = (filter) => query(() => goals.filter((goal) => matches(goal, filter)))
  Goal.findOne = (filter) =>
    query(() => goals.find((goal) => matches(goal, filter)) || null)
  Task.find = (filter) => query(() => tasks.filter((task) => matches(task, filter)))
  User.findById = (id) => ({
    select() {
      return this
    },
    lean() {
      return Promise.resolve(
        String(id) === String(ownerId)
          ? {
              _id: ownerId,
              name: 'Calendar owner',
              email: 'calendar@example.invalid',
              timezone: 'Asia/Kolkata',
              sessionVersion: 0,
              isEmailVerified: true,
            }
          : null,
      )
    },
  })

  const app = express()
  app.use(cookieParser())
  app.use('/api/calendar', createCalendarRouter(config))
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/calendar/export.ics`
  const token = signSessionToken(String(ownerId), config.jwtSecret)
  const cookie = `${SESSION_COOKIE_NAME}=${token}`

  try {
    const unauthorized = await fetch(baseUrl)
    assert.equal(unauthorized.status, 401)

    const response = await fetch(baseUrl, { headers: { Cookie: cookie } })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /text\/calendar/)
    assert.match(response.headers.get('content-disposition'), /finit-calendar\.ics/)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const calendar = await response.text()
    assert.match(calendar, /X-WR-TIMEZONE:Asia\/Kolkata/)
    assert.match(calendar, /SUMMARY:Write tests/)
    assert.match(calendar, /SUMMARY:Goal deadline: Ship FINIT/)
    assert.ok(!calendar.includes('Foreign task'))
    assert.ok(!calendar.includes('Private goal'))

    const goalResponse = await fetch(`${baseUrl}?goalId=${goalId}`, {
      headers: { Cookie: cookie },
    })
    assert.equal(goalResponse.status, 200)
    const goalCalendar = await goalResponse.text()
    assert.match(goalCalendar, /SUMMARY:Write tests/)
    assert.match(goalCalendar, /SUMMARY:Goal deadline: Ship FINIT/)
    assert.ok(!goalCalendar.includes('Foreign task'))

    const foreignGoalResponse = await fetch(`${baseUrl}?goalId=${otherGoalId}`, {
      headers: { Cookie: cookie },
    })
    assert.equal(foreignGoalResponse.status, 404)
    assert.equal((await foreignGoalResponse.json()).code, 'GOAL_NOT_FOUND')

    const invalidGoalResponse = await fetch(`${baseUrl}?goalId=not-an-id`, {
      headers: { Cookie: cookie },
    })
    assert.equal(invalidGoalResponse.status, 400)

    tasks.splice(0)
    goals.splice(0)
    const emptyResponse = await fetch(baseUrl, { headers: { Cookie: cookie } })
    assert.equal(emptyResponse.status, 200)
    const emptyCalendar = await emptyResponse.text()
    assert.match(emptyCalendar, /BEGIN:VCALENDAR[\s\S]*END:VCALENDAR/)
    assert.equal((emptyCalendar.match(/BEGIN:VEVENT/g) || []).length, 0)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
    Goal.find = originals.goalFind
    Goal.findOne = originals.goalFindOne
    Task.find = originals.taskFind
    User.findById = originals.userFindById
  }
})
