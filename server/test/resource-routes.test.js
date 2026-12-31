import assert from 'node:assert/strict'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { signSessionToken, SESSION_COOKIE_NAME } from '../config/session.js'
import { createAuthRouter } from '../routes/auth.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { createGoalsRouter } from '../routes/goals.js'
import { createTasksRouter } from '../routes/tasks.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import User from '../models/User.js'

test('goal and task schemas define ownership, date-only fields, and lifecycle defaults', () => {
  assert.equal(Goal.schema.options.timestamps, true)
  assert.equal(Task.schema.options.timestamps, true)
  assert.equal(Goal.schema.path('owner').options.required, true)
  assert.equal(Task.schema.path('owner').options.required, true)
  assert.equal(Goal.schema.path('status').defaultValue, 'active')
  assert.equal(Task.schema.path('status').defaultValue, 'pending')
  assert.equal(Task.schema.path('priority').defaultValue, 'medium')
  assert.equal(Goal.schema.path('startDate').instance, 'String')
  assert.equal(Goal.schema.path('targetDate').instance, 'String')
  assert.equal(Task.schema.path('dueDate').instance, 'String')
  assert.equal(Task.schema.path('completedAt').instance, 'Date')
})

function query(resolve) {
  return {
    sort() {
      return this
    },
    lean() {
      return Promise.resolve(resolve())
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolve()).then(onFulfilled, onRejected)
    },
  }
}

function matches(document, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return expected.some((condition) => matches(document, condition))
    }

    const actual = document[key]
    if (expected instanceof RegExp) {
      return expected.test(String(actual || ''))
    }
    if (expected === null) {
      return actual === null || actual === undefined
    }
    if (expected && typeof expected === 'object' && '$in' in expected) {
      return expected.$in.some((value) => String(value) === String(actual))
    }
    return String(actual) === String(expected)
  })
}

function createDocument(Model, values, store) {
  const now = new Date()
  const document = new Model({
    ...values,
    createdAt: values.createdAt || now,
    updatedAt: values.updatedAt || now,
  })
  document.save = async () => {
    await document.validate()
    document.updatedAt = new Date()
    store.set(String(document._id), document)
    return document
  }
  document.deleteOne = async () => {
    store.delete(String(document._id))
    return { acknowledged: true, deletedCount: 1 }
  }
  store.set(String(document._id), document)
  return document
}

test('goal and task routes validate input, enforce ownership, and calculate progress', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: 'resource-route-test-secret-that-is-long-enough',
    nodeEnv: 'development',
  }
  const ownerId = new mongoose.Types.ObjectId()
  const otherOwnerId = new mongoose.Types.ObjectId()
  const users = new Map([
    [String(ownerId), { _id: ownerId, name: 'Owner', email: 'owner@example.invalid' }],
    [
      String(otherOwnerId),
      { _id: otherOwnerId, name: 'Other Owner', email: 'other@example.invalid' },
    ],
  ])
  const goals = new Map()
  const tasks = new Map()
  const originals = {
    goalCreate: Goal.create,
    goalExists: Goal.exists,
    goalFind: Goal.find,
    goalFindOne: Goal.findOne,
    taskAggregate: Task.aggregate,
    taskCreate: Task.create,
    taskExists: Task.exists,
    taskFind: Task.find,
    taskFindOne: Task.findOne,
    userFindById: User.findById,
  }

  Goal.create = async (values) => {
    const goal = createDocument(Goal, values, goals)
    await goal.validate()
    return goal
  }
  Goal.exists = async (filter) =>
    [...goals.values()].some((goal) => matches(goal, filter))
      ? { _id: new mongoose.Types.ObjectId() }
      : null
  Goal.find = (filter) =>
    query(() => [...goals.values()].filter((goal) => matches(goal, filter)))
  Goal.findOne = (filter) =>
    query(() => [...goals.values()].find((goal) => matches(goal, filter)) || null)

  Task.create = async (values) => {
    const task = createDocument(Task, values, tasks)
    await task.validate()
    return task
  }
  Task.find = (filter) =>
    query(() => [...tasks.values()].filter((task) => matches(task, filter)))
  Task.findOne = (filter) =>
    query(() => [...tasks.values()].find((task) => matches(task, filter)) || null)
  Task.exists = async (filter) =>
    [...tasks.values()].some((task) => matches(task, filter))
      ? { _id: new mongoose.Types.ObjectId() }
      : null
  Task.aggregate = async (pipeline) => {
    const filter = pipeline[0].$match
    const includedGoals = new Set(filter.goalId.$in.map(String))
    const grouped = new Map()
    for (const task of tasks.values()) {
      if (
        String(task.owner) !== String(filter.owner) ||
        !includedGoals.has(String(task.goalId))
      ) {
        continue
      }
      const id = String(task.goalId)
      const row = grouped.get(id) || {
        _id: task.goalId,
        total: 0,
        completed: 0,
      }
      row.total += 1
      if (task.status === 'completed') {
        row.completed += 1
      }
      grouped.set(id, row)
    }
    return [...grouped.values()]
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

  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', createAuthRouter(config))
  app.use('/api/goals', createGoalsRouter(config))
  app.use('/api/tasks', createTasksRouter(config))
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`

  try {
    const csrfResponse = await fetch(`${baseUrl}/auth/csrf`)
    const csrfBody = await csrfResponse.json()
    const csrfCookie = csrfResponse.headers.get('set-cookie').split(';', 1)[0]
    const sessionFor = (id) =>
      `${SESSION_COOKIE_NAME}=${signSessionToken(String(id), config.jwtSecret)}`

    async function request(path, { body, csrf = true, method = 'GET', userId = ownerId } = {}) {
      const headers = {}
      if (userId) {
        headers.cookie = `${csrfCookie}; ${sessionFor(userId)}`
      }
      if (body !== undefined) {
        headers['content-type'] = 'application/json'
      }
      if (csrf && !['GET', 'HEAD'].includes(method)) {
        headers.origin = config.clientOrigin
        headers['x-csrf-token'] = csrfBody.csrfToken
      }
      return fetch(`${baseUrl}${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers,
        method,
      })
    }

    const unauthenticated = await request('/goals', { userId: null })
    assert.equal(unauthenticated.status, 401)
    const unauthenticatedTasks = await request('/tasks', { userId: null })
    assert.equal(unauthenticatedTasks.status, 401)
    const csrfRejected = await request('/goals', {
      method: 'POST',
      csrf: false,
      body: { title: 'Blocked without CSRF' },
    })
    assert.equal(csrfRejected.status, 403)

    const invalidGoalId = await request('/goals/not-an-id')
    assert.equal(invalidGoalId.status, 400)
    const emptyGoal = await request('/goals', {
      method: 'POST',
      body: { title: '   ' },
    })
    assert.equal(emptyGoal.status, 400)

    const invalidDateRange = await request('/goals', {
      method: 'POST',
      body: {
        title: 'Invalid range',
        startDate: '2026-10-02',
        targetDate: '2026-10-01',
      },
    })
    assert.equal(invalidDateRange.status, 400)
    assert.equal((await invalidDateRange.json()).code, 'INVALID_DATE_RANGE')
    const invalidCalendarDate = await request('/goals', {
      method: 'POST',
      body: { title: 'Invalid date', startDate: '2026-02-30' },
    })
    assert.equal(invalidCalendarDate.status, 400)

    const ownerFieldRejected = await request('/goals', {
      method: 'POST',
      body: { title: 'No mass assignment', owner: String(otherOwnerId) },
    })
    assert.equal(ownerFieldRejected.status, 400)

    const createdGoalResponse = await request('/goals', {
      method: 'POST',
      body: {
        title: 'Learn watercolor',
        description: 'Practice with short sessions.',
        startDate: '2026-04-01',
        targetDate: '2026-06-01',
      },
    })
    assert.equal(createdGoalResponse.status, 201)
    const createdGoal = (await createdGoalResponse.json()).goal
    assert.equal(createdGoal.status, 'active')
    assert.equal(createdGoal.progress, 0)
    assert.equal(createdGoal.totalTaskCount, 0)
    assert.equal('owner' in createdGoal, false)

    const goalList = await request('/goals')
    assert.equal((await goalList.json()).goals[0].progress, 0)
    const invalidGoalEdit = await request(`/goals/${createdGoal.id}`, {
      method: 'PUT',
      body: { startDate: '2026-07-01' },
    })
    assert.equal(invalidGoalEdit.status, 400)
    const goalEdit = await request(`/goals/${createdGoal.id}`, {
      method: 'PUT',
      body: { title: 'Watercolor practice', status: 'completed' },
    })
    const updatedGoal = (await goalEdit.json()).goal
    assert.equal(updatedGoal.title, 'Watercolor practice')
    assert.equal(updatedGoal.status, 'completed')
    const reopenedGoal = await request(`/goals/${createdGoal.id}`, {
      method: 'PUT',
      body: { status: 'active' },
    })
    assert.equal((await reopenedGoal.json()).goal.status, 'active')

    const invalidTaskId = await request('/tasks/not-an-id')
    assert.equal(invalidTaskId.status, 400)
    const invalidTask = await request('/tasks', {
      method: 'POST',
      body: { title: '' },
    })
    assert.equal(invalidTask.status, 400)
    const invalidTaskDate = await request('/tasks', {
      method: 'POST',
      body: { title: 'Bad date', dueDate: '2026-02-30' },
    })
    assert.equal(invalidTaskDate.status, 400)
    const taskOwnerFieldRejected = await request('/tasks', {
      method: 'POST',
      body: { title: 'No mass assignment', owner: String(otherOwnerId) },
    })
    assert.equal(taskOwnerFieldRejected.status, 400)

    const otherGoal = createDocument(
      Goal,
      { owner: otherOwnerId, title: 'Other person’s goal' },
      goals,
    )
    const hiddenGoal = await request(`/goals/${otherGoal._id}`)
    assert.equal(hiddenGoal.status, 404)
    const crossOwnerAssociation = await request('/tasks', {
      method: 'POST',
      body: { title: 'Invalid association', goalId: String(otherGoal._id) },
    })
    assert.equal(crossOwnerAssociation.status, 404)

    const firstTaskResponse = await request('/tasks', {
      method: 'POST',
      body: {
        title: 'Mix a small palette',
        dueDate: '2026-04-10',
        priority: 'high',
        goalId: createdGoal.id,
      },
    })
    assert.equal(firstTaskResponse.status, 201)
    const firstTask = (await firstTaskResponse.json()).task
    const taskDetails = await request(`/tasks/${firstTask.id}`)
    assert.equal((await taskDetails.json()).task.id, firstTask.id)
    const secondTaskResponse = await request('/tasks', {
      method: 'POST',
      body: {
        title: 'Paint a study',
        dueDate: '2026-04-12',
        priority: 'medium',
        goalId: createdGoal.id,
      },
    })
    const secondTask = (await secondTaskResponse.json()).task
    assert.equal(secondTaskResponse.status, 201)
    assert.equal(firstTask.status, 'pending')
    assert.equal(firstTask.completedAt, null)

    createDocument(
      Task,
      {
        owner: otherOwnerId,
        goalId: createdGoal.id,
        title: 'Foreign task must not count',
      },
      tasks,
    )

    const ownGoalDetails = await request(`/goals/${createdGoal.id}`)
    const details = await ownGoalDetails.json()
    assert.equal(details.goal.totalTaskCount, 2)
    assert.equal(details.goal.progress, 0)
    assert.equal(details.tasks.length, 2)

    const completedResponse = await request(`/tasks/${firstTask.id}/complete`, {
      method: 'PATCH',
      body: {},
    })
    const completedTask = (await completedResponse.json()).task
    assert.equal(completedResponse.status, 200)
    assert.equal(completedTask.status, 'completed')
    assert.ok(completedTask.completedAt)
    const progressAfterComplete = await request(`/goals/${createdGoal.id}`)
    assert.equal((await progressAfterComplete.json()).goal.progress, 50)

    const undoneResponse = await request(`/tasks/${firstTask.id}/undo`, {
      method: 'PATCH',
      body: {},
    })
    const undoneTask = (await undoneResponse.json()).task
    assert.equal(undoneTask.status, 'pending')
    assert.equal(undoneTask.completedAt, null)
    await request(`/tasks/${firstTask.id}/complete`, {
      method: 'PATCH',
      body: {},
    })

    const taskEdit = await request(`/tasks/${secondTask.id}`, {
      method: 'PUT',
      body: {
        title: 'Updated study',
        priority: 'low',
        goalId: null,
      },
    })
    const updatedTask = (await taskEdit.json()).task
    assert.equal(taskEdit.status, 200)
    assert.equal(updatedTask.title, 'Updated study')
    assert.equal(updatedTask.priority, 'low')
    assert.equal(updatedTask.goalId, null)

    const filteredTasks = await request('/tasks?status=completed&priority=high')
    const filteredBody = await filteredTasks.json()
    assert.equal(filteredBody.tasks.length, 1)
    assert.equal(filteredBody.tasks[0].id, firstTask.id)
    const searchedTasks = await request('/tasks?search=Updated%20study')
    assert.equal((await searchedTasks.json()).tasks.length, 1)
    const filteredByGoal = await request(`/tasks?goalId=${createdGoal.id}`)
    assert.equal((await filteredByGoal.json()).tasks.length, 1)
    const invalidFilter = await request('/tasks?priority=urgent')
    assert.equal(invalidFilter.status, 400)

    const hiddenTask = createDocument(
      Task,
      { owner: otherOwnerId, title: 'Private task' },
      tasks,
    )
    const hiddenTaskResponse = await request(`/tasks/${hiddenTask._id}`)
    assert.equal(hiddenTaskResponse.status, 404)
    const hiddenTaskEdit = await request(`/tasks/${hiddenTask._id}`, {
      method: 'PUT',
      body: { title: 'Take over task' },
    })
    assert.equal(hiddenTaskEdit.status, 404)

    const goalDeleteWithTask = await request(`/goals/${createdGoal.id}`, {
      method: 'DELETE',
      body: {},
    })
    assert.equal(goalDeleteWithTask.status, 409)
    const deleteFirstTask = await request(`/tasks/${firstTask.id}`, {
      method: 'DELETE',
      body: {},
    })
    assert.equal(deleteFirstTask.status, 200)
    const progressAfterDelete = await request(`/goals/${createdGoal.id}`)
    assert.equal((await progressAfterDelete.json()).goal.totalTaskCount, 0)
    const deleteSecondTask = await request(`/tasks/${secondTask.id}`, {
      method: 'DELETE',
      body: {},
    })
    assert.equal(deleteSecondTask.status, 200)
    assert.equal((await request(`/tasks/${secondTask.id}`)).status, 404)
    const deleteGoalResponse = await request(`/goals/${createdGoal.id}`, {
      method: 'DELETE',
      body: {},
    })
    assert.equal(deleteGoalResponse.status, 200)
    assert.equal((await request(`/goals/${createdGoal.id}`)).status, 404)
  } finally {
    Goal.create = originals.goalCreate
    Goal.exists = originals.goalExists
    Goal.find = originals.goalFind
    Goal.findOne = originals.goalFindOne
    Task.aggregate = originals.taskAggregate
    Task.create = originals.taskCreate
    Task.exists = originals.taskExists
    Task.find = originals.taskFind
    Task.findOne = originals.taskFindOne
    User.findById = originals.userFindById
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
