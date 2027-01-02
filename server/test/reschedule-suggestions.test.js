import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { signSessionToken } from '../config/session.js'
import { errorHandler } from '../middleware/errorHandler.js'
import User from '../models/User.js'
import Task from '../models/Task.js'
import { createRescheduleSuggestionsRouter } from '../routes/rescheduleSuggestions.js'
import { createGeminiRescheduleSuggester } from '../services/geminiRescheduleSuggester.js'

function fakeQuery(resolve) {
  return {
    lean() {
      return this
    },
    select() {
      return this
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve().then(resolve).then(onFulfilled, onRejected)
    },
  }
}

function dateOnlyDaysFrom(value, days) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

test('Gemini reschedule suggestions are validated and never applied automatically', async () => {
  const today = '2026-04-12'
  const tasks = [
    { taskId: 'task-a', title: 'Prepare launch notes', dueDate: '2026-04-10' },
    { taskId: 'task-b', title: 'Review metrics', dueDate: '2026-04-11' },
  ]
  let request
  const suggester = createGeminiRescheduleSuggester({
    apiKeyProvider: () => 'test-key',
    clientFactory: () => ({
      models: {
        async generateContent(options) {
          request = options
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'suggest_reschedules',
                        args: {
                          tasks: [
                            { taskId: 'task-a', dueDate: '2026-04-13' },
                            { taskId: 'task-b', dueDate: '2026-04-15' },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            ],
          }
        },
      },
    }),
  })

  const suggestions = await suggester({
    tasks,
    today,
    timezone: 'America/Los_Angeles',
  })
  assert.deepEqual(suggestions, [
    { taskId: 'task-a', dueDate: '2026-04-13' },
    { taskId: 'task-b', dueDate: '2026-04-15' },
  ])
  assert.deepEqual(JSON.parse(request.contents), {
    today,
    timezone: 'America/Los_Angeles',
    tasks,
  })
})

test('Gemini reschedule suggestions reject past dates and duplicate task IDs', async () => {
  const makeSuggester = (suggestions) =>
    createGeminiRescheduleSuggester({
      apiKeyProvider: () => 'test-key',
      clientFactory: () => ({
        models: {
          async generateContent() {
            return {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        functionCall: {
                          name: 'suggest_reschedules',
                          args: { tasks: suggestions },
                        },
                      },
                    ],
                  },
                },
              ],
            }
          },
        },
      }),
    })
  const task = {
    taskId: 'task-a',
    title: 'Prepare launch notes',
    dueDate: '2026-04-10',
  }

  await assert.rejects(
    makeSuggester([{ taskId: 'task-a', dueDate: '2026-04-11' }])({
      tasks: [task],
      today: '2026-04-12',
      timezone: 'UTC',
    }),
    { code: 'INVALID_RESCHEDULE_SUGGESTIONS' },
  )
  await assert.rejects(
    makeSuggester([
      { taskId: 'task-a', dueDate: '2026-04-13' },
      { taskId: 'task-a', dueDate: '2026-04-14' },
    ])({
      tasks: [task, { ...task, taskId: 'task-b' }],
      today: '2026-04-12',
      timezone: 'UTC',
    }),
    { code: 'INVALID_RESCHEDULE_SUGGESTIONS' },
  )
})

test('reschedule suggestion route authenticates, scopes overdue tasks, and makes no task writes', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: 'reschedule-test-jwt-secret-long-enough-for-validation',
    nodeEnv: 'development',
  }
  const ownerId = new mongoose.Types.ObjectId()
  const taskId = new mongoose.Types.ObjectId()
  const today = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .formatToParts(new Date())
    .reduce((result, part) => ({ ...result, [part.type]: part.value }), {})
  const todayValue = `${today.year}-${today.month}-${today.day}`
  const overdueTask = {
    _id: taskId,
    title: 'Finish project brief',
    dueDate: dateOnlyDaysFrom(todayValue, -1),
  }
  const originalUserFindById = User.findById
  const originalTaskFind = Task.find
  let lastTaskFilter
  let suggestionCalls = 0

  User.findById = (id) =>
    fakeQuery(() =>
      String(id) === String(ownerId)
        ? {
            _id: ownerId,
            name: 'Test Owner',
            email: 'owner@example.invalid',
            timezone: 'UTC',
            sessionVersion: 0,
          }
        : null,
    )
  Task.find = (filter) => {
    lastTaskFilter = filter
    return fakeQuery(() => [overdueTask])
  }

  const suggest = async ({ tasks }) => {
    suggestionCalls += 1
    return tasks.map(({ taskId: requestedTaskId }) => ({
      taskId: requestedTaskId,
      dueDate: dateOnlyDaysFrom(todayValue, 1),
    }))
  }
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use(
    '/api/ai/reschedule-suggestions',
    createRescheduleSuggestionsRouter(config, { suggest }),
  )
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `http://127.0.0.1:${server.address().port}/api/ai/reschedule-suggestions`

  try {
    const csrfToken = randomBytes(32).toString('base64url')
    const headers = {
      'content-type': 'application/json',
      cookie: `finit_csrf=${csrfToken}; finit_session=${signSessionToken(
        String(ownerId),
        config.jwtSecret,
      )}`,
      origin: config.clientOrigin,
      'x-csrf-token': csrfToken,
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ taskIds: [String(taskId)] }),
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      success: true,
      suggestions: [
        {
          taskId: String(taskId),
          dueDate: dateOnlyDaysFrom(todayValue, 1),
        },
      ],
    })
    assert.equal(suggestionCalls, 1)
    assert.equal(String(lastTaskFilter.owner), String(ownerId))
    assert.deepEqual(lastTaskFilter._id.$in, [String(taskId)])
    assert.equal(lastTaskFilter.status, 'pending')
    assert.equal(lastTaskFilter.dueDate.$lt, todayValue)

    const duplicateIdsResponse = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ taskIds: [String(taskId), String(taskId)] }),
    })
    assert.equal(duplicateIdsResponse.status, 400)
    assert.equal(suggestionCalls, 1)
  } finally {
    User.findById = originalUserFindById
    Task.find = originalTaskFind
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
