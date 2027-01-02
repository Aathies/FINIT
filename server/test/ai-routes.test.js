import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, signSessionToken } from '../config/session.js'
import { HttpError } from '../errors/HttpError.js'
import { errorHandler } from '../middleware/errorHandler.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import User from '../models/User.js'
import { createAiRouter } from '../routes/ai.js'
import { createFastAiRouter } from '../routes/fastAi.js'

const config = {
  clientOrigin: 'http://localhost:5173',
  jwtSecret: 'ai-planning-test-secret-that-is-long-enough',
  nodeEnv: 'development',
}

function utcToday() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function addUtcDays(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function matches(document, filter) {
  return Object.entries(filter).every(
    ([key, value]) => String(document[key] ?? '') === String(value ?? ''),
  )
}

async function withAiServer(generatePlan, run, generateFastPlan) {
  const ownerId = new mongoose.Types.ObjectId()
  const otherOwnerId = new mongoose.Types.ObjectId()
  const goalId = new mongoose.Types.ObjectId()
  const today = utcToday()
  const goal = {
    _id: goalId,
    owner: ownerId,
    title: 'Build a portfolio',
    description: 'Publish practical work.',
    startDate: today,
    targetDate: '9999-12-31',
    status: 'active',
  }
  const goals = new Map([[String(goalId), goal]])
  const users = new Map([
    [String(ownerId), { _id: ownerId, name: 'Planner', email: 'planner@example.invalid', timezone: 'UTC' }],
    [String(otherOwnerId), { _id: otherOwnerId, name: 'Other', email: 'other@example.invalid', timezone: 'UTC' }],
  ])
  const tasks = new Map()
  const timingLogs = []
  const originals = {
    goalFindOne: Goal.findOne,
    taskFind: Task.find,
    taskInsertMany: Task.insertMany,
    userFindById: User.findById,
    startSession: mongoose.startSession,
  }
  let failSave = false

  Goal.findOne = (filter) => ({
    async lean() {
      const candidate = goals.get(String(filter._id))
      return candidate && String(candidate.owner) === String(filter.owner)
        ? candidate
        : null
    },
  })
  Task.find = (filter) => {
    let sort = null
    let limit = Infinity
    const chain = {
      select() {
        return chain
      },
      sort(value) {
        sort = value
        return chain
      },
      limit(value) {
        limit = value
        return chain
      },
      async lean() {
        const found = [...tasks.values()].filter((task) => matches(task, filter))
        if (sort) {
          const [[field, direction]] = Object.entries(sort)
          found.sort(
            (first, second) =>
              String(first[field] ?? '').localeCompare(String(second[field] ?? '')) *
              direction,
          )
        }
        return found.slice(0, limit)
      },
    }
    return chain
  }
  Task.insertMany = async (documents) => {
    if (failSave) {
      throw new Error('Simulated private database failure')
    }
    const prepared = documents.map(
      (document) =>
        new Task({
          ...document,
          _id: new mongoose.Types.ObjectId(),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
    )
    for (const task of prepared) {
      await task.validate()
    }
    const duplicate = prepared.some((candidate) =>
      [...tasks.values()].some(
        (stored) =>
          String(stored.owner) === String(candidate.owner) &&
          String(stored.goalId) === String(candidate.goalId) &&
          stored.planRequestId === candidate.planRequestId &&
          stored.planTaskIndex === candidate.planTaskIndex,
      ),
    )
    if (duplicate) {
      const error = new Error('Duplicate key')
      error.code = 11000
      throw error
    }
    for (const task of prepared) {
      tasks.set(String(task._id), task)
    }
    return prepared
  }
  User.findById = (id) => ({
    select() {
      return {
        async lean() {
          return users.get(String(id)) || null
        },
      }
    },
  })
  mongoose.startSession = async () => ({
    async withTransaction(callback) {
      return callback()
    },
    async endSession() {},
  })

  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use(
    '/api/ai/generate-plan/fast',
    createFastAiRouter(config, { generatePlan: generateFastPlan }),
  )
  app.use(
    '/api/ai',
    createAiRouter(config, {
      generatePlan,
      logTiming: (message) => timingLogs.push(message),
    }),
  )
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/ai`
  const csrfToken = randomBytes(32).toString('base64url')

  async function request({
    body = { goalId: String(goalId) },
    idempotencyKey = randomUUID(),
    userId = ownerId,
    csrf = true,
    path = '/generate-plan',
  } = {}) {
    const headers = {
      'content-type': 'application/json',
      cookie: `${CSRF_COOKIE_NAME}=${csrfToken}; ${SESSION_COOKIE_NAME}=${signSessionToken(
        String(userId),
        config.jwtSecret,
      )}`,
      origin: config.clientOrigin,
    }
    if (csrf) {
      headers['x-csrf-token'] = csrfToken
    }
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey
    }
    return fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
  }

  try {
    await run({
      failDatabaseSave(value) {
        failSave = value
      },
      goal,
      goalId,
      otherOwnerId,
      ownerId,
      request,
      tasks,
      today,
      timingLogs,
    })
  } finally {
    Goal.findOne = originals.goalFindOne
    Task.find = originals.taskFind
    Task.insertMany = originals.taskInsertMany
    User.findById = originals.userFindById
    mongoose.startSession = originals.startSession
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

test('AI plan route authenticates, checks ownership, validates input and rejects unsafe plans', async () => {
  let generated = { tasks: [] }
  await withAiServer(async () => generated, async ({ goal, otherOwnerId, request, tasks, today }) => {
    const unauthenticated = await request({ userId: null })
    assert.equal(unauthenticated.status, 401)

    const missingId = await request({ body: {} })
    assert.equal(missingId.status, 400)
    assert.equal((await missingId.json()).code, 'GOAL_ID_REQUIRED')

    const invalidId = await request({ body: { goalId: 'bad-id' } })
    assert.equal(invalidId.status, 400)
    assert.equal((await invalidId.json()).code, 'INVALID_ID')

    const missingKey = await request({ idempotencyKey: '' })
    assert.equal(missingKey.status, 400)
    assert.equal((await missingKey.json()).code, 'INVALID_IDEMPOTENCY_KEY')

    const noCsrf = await request({ csrf: false })
    assert.equal(noCsrf.status, 403)

    const unauthorized = await request({ userId: otherOwnerId })
    assert.equal(unauthorized.status, 404)
    assert.equal((await unauthorized.json()).code, 'GOAL_NOT_FOUND')

    goal.targetDate = null
    const noTarget = await request()
    assert.equal(noTarget.status, 400)
    assert.equal((await noTarget.json()).code, 'GOAL_TARGET_DATE_REQUIRED')
    goal.targetDate = '9999-12-31'

    const invalidPlans = [
      { tasks: [] },
      { tasks: [{ title: 'Malformed date', description: 'Details', date: '2027-02-30', priority: 'low' }] },
      { tasks: [{ title: 'Past task', description: 'Details', date: '2000-01-01', priority: 'low' }] },
      { tasks: [{ title: 'Bad priority', description: 'Details', date: today, priority: 'urgent' }] },
      { tasks: [{ title: 'No description', description: '', date: today, priority: 'medium' }] },
    ]
    for (const plan of invalidPlans) {
      generated = plan
      const response = await request()
      assert.equal(response.status, 502)
      assert.equal((await response.json()).code, 'INVALID_GENERATED_PLAN')
    }
    goal.targetDate = today
    generated = {
      tasks: [
        {
          title: 'Beyond target',
          description: 'This task falls after the goal target date.',
          date: addUtcDays(today, 1),
          priority: 'low',
        },
      ],
    }
    const outsideGoalPeriod = await request()
    assert.equal(outsideGoalPeriod.status, 502)
    assert.equal((await outsideGoalPeriod.json()).code, 'INVALID_GENERATED_PLAN')
    assert.equal(tasks.size, 0)
  })
})

test('AI plan route persists tasks and returns the same tasks for an idempotent retry', async () => {
  let generatorCalls = 0
  let receivedTimezone
  await withAiServer(
    async ({ currentDate, timezone }) => {
      generatorCalls += 1
      receivedTimezone = timezone
      return {
        tasks: [
          {
            title: 'Scope the portfolio',
            description: 'Choose the audience and examples to include.',
            date: currentDate,
            priority: 'high',
          },
          {
            title: 'Draft the project stories',
            description: 'Describe the problem, process, and outcome.',
            date: addUtcDays(currentDate, 5),
            priority: 'medium',
          },
        ],
      }
    },
    async ({ request, tasks, today, timingLogs }) => {
      const idempotencyKey = randomUUID()
      const firstResponse = await request({ idempotencyKey })
      const firstBody = await firstResponse.json()
      assert.equal(firstResponse.status, 201)
      assert.equal(firstBody.replayed, false)
      assert.equal(firstBody.tasks.length, 2)
      assert.equal(firstBody.tasks[0].dueDate, today)
      assert.equal(firstBody.tasks[1].dueDate, addUtcDays(today, 5))
      assert.equal(receivedTimezone, 'UTC')
      assert.equal('owner' in firstBody.tasks[0], false)
      assert.equal('planRequestId' in firstBody.tasks[0], false)
      assert.equal(generatorCalls, 1)
      assert.equal(tasks.size, 2)
      assert.match(
        timingLogs[0],
        /^AI planner timing: Gemini: \d+ms, Validation: \d+ms, MongoDB: \d+ms, Total: \d+ms$/,
      )
      assert.equal(timingLogs[0].includes('Scope the portfolio'), false)

      const retryResponse = await request({ idempotencyKey })
      const retryBody = await retryResponse.json()
      assert.equal(retryResponse.status, 200)
      assert.equal(retryBody.replayed, true)
      assert.deepEqual(
        retryBody.tasks.map((task) => task.id),
        firstBody.tasks.map((task) => task.id),
      )
      assert.equal(generatorCalls, 1)
      assert.equal(tasks.size, 2)
    },
  )
})

test('custom task generation retries wrong counts and preserves requested positions across providers', async () => {
  let geminiCalls = 0
  let cloudflareCalls = 0
  await withAiServer(
    async (context) => {
      geminiCalls += 1
      if (geminiCalls === 1) {
        return {
          tasks: [
            {
              title: 'Only one task',
              description: 'This first attempt is intentionally incomplete.',
              date: context.currentDate,
              priority: 'medium',
            },
          ],
        }
      }
      assert.equal(context.correction.includes('exactly 2'), true)
      return {
        tasks: [
          {
            title: 'Prepare the release',
            description: 'Complete the remaining release preparation.',
            date: context.currentDate,
            priority: 'high',
          },
          {
            title: 'Gemini launch',
            description: 'Publish the completed release.',
            date: addUtcDays(context.currentDate, 1),
            priority: 'medium',
          },
        ],
      }
    },
    async ({ goalId, request, tasks, today }) => {
      const instructions = 'Task 2 should be Gemini launch.'
      const geminiResponse = await request({
        body: { goalId: String(goalId), taskCount: 2, instructions },
      })
      const geminiBody = await geminiResponse.json()
      assert.equal(geminiResponse.status, 201)
      assert.equal(geminiBody.tasks.length, 2)
      assert.equal(geminiBody.tasks[1].title, 'Gemini launch')
      assert.equal(geminiCalls, 2)

      const fastResponse = await request({
        body: {
          goalId: String(goalId),
          taskCount: 2,
          instructions: 'Task 2 should be Fast launch.',
        },
        path: '/generate-plan/fast',
      })
      const fastBody = await fastResponse.json()
      assert.equal(fastResponse.status, 201)
      assert.equal(fastBody.tasks.length, 2)
      assert.equal(fastBody.tasks[1].title, 'Fast launch')
      assert.equal(cloudflareCalls, 2)
      assert.equal(tasks.size, 4)
      assert.equal(geminiBody.tasks[0].dueDate, today)
    },
    async (context) => {
      cloudflareCalls += 1
      if (cloudflareCalls === 1) {
        return {
          tasks: Array.from({ length: 26 }, (_, index) => ({
            title: `Fast task ${index + 1}`,
            date: context.currentDate,
          })),
        }
      }
      assert.equal(context.correction.includes('exactly 2'), true)
      return {
        tasks: [
          { title: 'Prepare Fast release', date: context.currentDate },
          { title: 'Fast launch', date: addUtcDays(context.currentDate, 1) },
        ],
      }
    },
  )
})

test('a repeated AI position mismatch is rejected without saving an incomplete plan', async () => {
  let generatorCalls = 0
  await withAiServer(
    async ({ currentDate }) => {
      generatorCalls += 1
      return {
        tasks: [
          {
            title: 'First step',
            description: 'Prepare the first step.',
            date: currentDate,
            priority: 'medium',
          },
          {
            title: 'Wrong position',
            description: 'This does not match the requested title.',
            date: addUtcDays(currentDate, 1),
            priority: 'medium',
          },
        ],
      }
    },
    async ({ goalId, request, tasks }) => {
      const response = await request({
        body: {
          goalId: String(goalId),
          taskCount: 2,
          instructions: 'Task 2 should be Publish release.',
        },
      })
      const body = await response.json()
      assert.equal(response.status, 502)
      assert.equal(body.code, 'AI_PLAN_CONSTRAINTS_UNMET')
      assert.equal(generatorCalls, 2)
      assert.equal(tasks.size, 0)
    },
  )
})

test('Gemini and Cloudflare share the productivity-only intent guard', async () => {
  let plannerCalls = 0
  await withAiServer(
    async () => {
      plannerCalls += 1
      return { tasks: [] }
    },
    async ({ goalId, request }) => {
      for (const path of ['/generate-plan', '/generate-plan/fast']) {
        const response = await request({
          body: { goalId: String(goalId), instructions: 'What is the time?' },
          path,
        })
        const body = await response.json()
        assert.equal(response.status, 400)
        assert.equal(body.code, 'UNSUPPORTED_AI_INTENT')
        assert.equal(
          body.message,
          "I'm your FINIT productivity assistant. I can help create, organize, update and reschedule your tasks and goals. This question is outside my planning capabilities.",
        )
      }
      const productivityRequest = await request({
        body: {
          goalId: String(goalId),
          instructions: 'Create a task to learn time zones.',
        },
      })
      assert.equal(productivityRequest.status, 502)
      assert.equal(plannerCalls, 1)
    },
    async () => {
      plannerCalls += 1
      return { tasks: [] }
    },
  )
})

test('AI plan route safely reports missing configuration and database save failures', async () => {
  let configured = false
  await withAiServer(
    async ({ currentDate }) => {
      if (!configured) {
        throw new HttpError(
          503,
          'GEMINI_NOT_CONFIGURED',
          'AI planning is unavailable because the Gemini API key is not configured.',
        )
      }
      return {
        tasks: [
          {
            title: 'Create a first draft',
            description: 'Write an initial outline.',
            date: currentDate,
            priority: 'medium',
          },
        ],
      }
    },
    async ({ failDatabaseSave, request, tasks }) => {
      const missingKey = await request()
      assert.equal(missingKey.status, 503)
      assert.equal((await missingKey.json()).code, 'GEMINI_NOT_CONFIGURED')
      assert.equal(tasks.size, 0)

      configured = true
      failDatabaseSave(true)
      const failedSave = await request()
      const failedSaveBody = await failedSave.json()
      assert.equal(failedSave.status, 500)
      assert.equal(failedSaveBody.code, 'TASK_SAVE_FAILED')
      assert.equal(failedSaveBody.message, 'The generated tasks could not be saved. Please try again.')
      assert.equal(tasks.size, 0)
    },
  )
})

test('concurrent submissions with the same idempotency key save only one task batch', async () => {
  let generateCalls = 0
  let releaseGeneration
  const generationGate = new Promise((resolve) => {
    releaseGeneration = resolve
  })
  await withAiServer(
    async ({ currentDate }) => {
      generateCalls += 1
      if (generateCalls === 2) {
        releaseGeneration()
      }
      await generationGate
      return {
        tasks: [
          {
            title: 'Prepare the first deliverable',
            description: 'Create a usable first version.',
            date: currentDate,
            priority: 'high',
          },
        ],
      }
    },
    async ({ request, tasks }) => {
      const idempotencyKey = randomUUID()
      const responses = await Promise.all([
        request({ idempotencyKey }),
        request({ idempotencyKey }),
      ])
      assert.deepEqual(
        responses.map((response) => response.status).sort(),
        [200, 201],
      )
      const bodies = await Promise.all(responses.map((response) => response.json()))
      assert.equal(bodies[0].tasks[0].id, bodies[1].tasks[0].id)
      assert.equal(tasks.size, 1)
      assert.equal(generateCalls, 2)
    },
  )
})

test('generated-task idempotency index is unique and only applies to AI task batches', () => {
  const index = Task.schema.indexes().find(
    ([fields]) => fields.planRequestId === 1,
  )
  assert.ok(index)
  assert.equal(index[1].unique, true)
  assert.deepEqual(index[1].partialFilterExpression, {
    planRequestId: { $type: 'string' },
  })
  assert.equal(Task.schema.path('planRequestId').options.select, false)
})

test('Fast AI route authenticates, checks goal ownership, persists, and replays idempotently', async () => {
  let generatorCalls = 0
  let receivedContext
  await withAiServer(
    async () => ({ tasks: [] }),
    async ({ goal, otherOwnerId, ownerId, request, tasks, today }) => {
      const unauthenticated = await request({
        path: '/generate-plan/fast',
        userId: null,
      })
      assert.equal(unauthenticated.status, 401)

      const noCsrf = await request({
        path: '/generate-plan/fast',
        csrf: false,
      })
      assert.equal(noCsrf.status, 403)

      const notOwner = await request({
        path: '/generate-plan/fast',
        userId: otherOwnerId,
      })
      assert.equal(notOwner.status, 404)
      assert.equal((await notOwner.json()).code, 'GOAL_NOT_FOUND')

      const key = randomUUID()
      const firstResponse = await request({
        path: '/generate-plan/fast',
        idempotencyKey: key,
      })
      const firstBody = await firstResponse.json()
      assert.equal(firstResponse.status, 201)
      assert.equal(firstBody.replayed, false)
      assert.equal(firstBody.tasks.length, 1)
      assert.equal(firstBody.tasks[0].title, 'Scope the portfolio')
      assert.equal(firstBody.tasks[0].dueDate, today)
      assert.equal(firstBody.tasks[0].goalId, String(goal._id))
      assert.equal(firstBody.tasks[0].priority, 'medium')
      assert.equal(firstBody.tasks[0].description, '')
      assert.equal(tasks.size, 1)
      assert.equal(String([...tasks.values()][0].owner), String(ownerId))
      assert.equal([...tasks.values()][0].planRequestId, `fast:${key}`)

      const replay = await request({
        path: '/generate-plan/fast',
        idempotencyKey: key,
      })
      const replayBody = await replay.json()
      assert.equal(replay.status, 200)
      assert.equal(replayBody.replayed, true)
      assert.equal(replayBody.tasks[0].id, firstBody.tasks[0].id)
      assert.equal(generatorCalls, 1)
      assert.equal(tasks.size, 1)
      assert.equal(receivedContext.goal.title, 'Build a portfolio')
    },
    async (context) => {
      generatorCalls += 1
      receivedContext = context
      return { tasks: [{ title: 'Scope the portfolio', date: context.currentDate }] }
    },
  )
})

test('Fast AI route returns safe provider errors without persisting tasks', async () => {
  await withAiServer(
    async () => ({ tasks: [] }),
    async ({ request, tasks }) => {
      const response = await request({ path: '/generate-plan/fast' })
      assert.equal(response.status, 429)
      const body = await response.json()
      assert.equal(body.code, 'CLOUDFLARE_RATE_LIMITED')
      assert.equal(body.message, 'Provider quota detail must not be shown.')
      assert.equal(tasks.size, 0)
    },
    async () => {
      throw new HttpError(
        429,
        'CLOUDFLARE_RATE_LIMITED',
        'Provider quota detail must not be shown.',
      )
    },
  )
})
