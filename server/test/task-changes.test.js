import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, signSessionToken } from '../config/session.js'
import { errorHandler } from '../middleware/errorHandler.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import User from '../models/User.js'
import { createTaskChangesRouter } from '../routes/taskChanges.js'
import { validateTaskChangeProposal } from '../validation/taskChanges.js'

const config = {
  clientOrigin: 'http://localhost:5173',
  jwtSecret: 'task-change-test-secret-long-enough-for-hmac',
  nodeEnv: 'development',
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00.000Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function todayUtc() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function withTaskChangeServer(
  generateGeminiChanges,
  run,
  generateCloudflareChanges = generateGeminiChanges,
) {
  const ownerId = new mongoose.Types.ObjectId()
  const goalId = new mongoose.Types.ObjectId()
  const today = todayUtc()
  const goal = {
    _id: goalId,
    owner: ownerId,
    title: 'Ship a product',
    description: 'Prepare a production release.',
    startDate: today,
    targetDate: '9999-12-31',
  }
  const taskMap = new Map()
  const tasks = Array.from({ length: 25 }, (_, index) => {
    const task = {
      _id: new mongoose.Types.ObjectId(),
      owner: ownerId,
      goalId,
      title: index === 17 ? 'Prepare release' : `Goal task ${index + 1}`,
      description: '',
      dueDate: addDays(today, index),
      reminderTime: index === 0 ? '09:15' : null,
      status: index === 3 ? 'completed' : 'pending',
      priority: 'medium',
      completedAt: index === 3 ? new Date() : null,
      createdAt: new Date(index),
      updatedAt: new Date(index),
    }
    taskMap.set(String(task._id), task)
    return task
  })
  const originalMethods = {
    userFindById: User.findById,
    goalFindOne: Goal.findOne,
    taskFind: Task.find,
    taskBulkWrite: Task.bulkWrite,
    startSession: mongoose.startSession,
  }
  let bulkWriteCalls = 0

  User.findById = (id) => ({
    select() {
      return {
        async lean() {
          return String(id) === String(ownerId)
            ? {
                _id: ownerId,
                name: 'Test Owner',
                email: 'owner@example.invalid',
                timezone: 'UTC',
                sessionVersion: 0,
              }
            : null
        },
      }
    },
  })
  Goal.findOne = (filter) => ({
    async lean() {
      return String(filter._id) === String(goalId) &&
        String(filter.owner) === String(ownerId)
        ? goal
        : null
    },
  })
  Task.find = (filter) => {
    const chain = {
      sort() {
        return chain
      },
      async lean() {
        return [...taskMap.values()].filter(
          (task) =>
            String(task.owner) === String(filter.owner) &&
            String(task.goalId) === String(filter.goalId),
        ).sort((first, second) =>
          first.dueDate.localeCompare(second.dueDate) ||
          first.createdAt - second.createdAt ||
          String(first._id).localeCompare(String(second._id)),
        )
      },
    }
    return chain
  }
  Task.bulkWrite = async (operations) => {
    bulkWriteCalls += 1
    let matchedCount = 0
    let deletedCount = 0
    let insertedCount = 0
    for (const operation of operations) {
      if (operation.deleteOne) {
        const task = taskMap.get(String(operation.deleteOne.filter._id))
        if (
          task &&
          task.status === 'pending' &&
          String(task.updatedAt) === String(operation.deleteOne.filter.updatedAt)
        ) {
          taskMap.delete(String(task._id))
          deletedCount += 1
        }
      } else if (operation.updateOne) {
        const task = taskMap.get(String(operation.updateOne.filter._id))
        if (
          task &&
          task.status === 'pending' &&
          String(task.updatedAt) === String(operation.updateOne.filter.updatedAt)
        ) {
          Object.assign(task, operation.updateOne.update.$set)
          task.updatedAt = new Date()
          matchedCount += 1
        }
      } else if (operation.insertOne) {
        const task = {
          _id: new mongoose.Types.ObjectId(),
          ...operation.insertOne.document,
        }
        taskMap.set(String(task._id), task)
        insertedCount += 1
      }
    }
    return { matchedCount, deletedCount, insertedCount }
  }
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
    '/api/ai/task-changes',
    createTaskChangesRouter(config, {
      generateGeminiChanges,
      generateCloudflareChanges,
    }),
  )
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/ai/task-changes`
  const csrfToken = randomBytes(32).toString('base64url')
  const headers = {
    'content-type': 'application/json',
    cookie: `${CSRF_COOKIE_NAME}=${csrfToken}; ${SESSION_COOKIE_NAME}=${signSessionToken(
      String(ownerId),
      config.jwtSecret,
    )}`,
    origin: config.clientOrigin,
    'x-csrf-token': csrfToken,
  }
  const post = (path, body) =>
    fetch(`${baseUrl}/${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })

  try {
    await run({
      bulkWriteCalls: () => bulkWriteCalls,
      goal,
      goalId,
      ownerId,
      post,
      taskMap,
      tasks,
      today,
    })
  } finally {
    User.findById = originalMethods.userFindById
    Goal.findOne = originalMethods.goalFindOne
    Task.find = originalMethods.taskFind
    if (originalMethods.taskBulkWrite === undefined) {
      delete Task.bulkWrite
    } else {
      Task.bulkWrite = originalMethods.taskBulkWrite
    }
    mongoose.startSession = originalMethods.startSession
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

test('task references use the current 1-based goal task list and reject invalid numbers', async () => {
  let plannerCalls = 0
  await withTaskChangeServer(
    async () => {
      plannerCalls += 1
      return { changes: [] }
    },
    async ({ goalId, post }) => {
      for (const taskNumber of [43, 0, -2]) {
        const response = await post('propose', {
          goalId: String(goalId),
          instructions: `Remove task ${taskNumber}.`,
        })
        const body = await response.json()
        assert.equal(response.status, 400)
        assert.equal(body.code, 'INVALID_TASK_NUMBER')
        assert.equal(
          body.message,
          `You currently have 25 tasks, so task ${taskNumber} does not exist. Please choose a task number between 1 and 25 or ask to add a task.`,
        )
      }
      assert.equal(plannerCalls, 0)
    },
  )
})

test('custom task changes are previewed first and applied only with explicit approval', async () => {
  let plannerInput
  await withTaskChangeServer(
    async (input) => {
      plannerInput = input
      return {
        changes: [
          {
            action: 'remove',
            taskId: input.tasks[12].taskId,
            reason: 'This step is unnecessary.',
          },
          {
            action: 'update',
            taskId: input.tasks[17].taskId,
            title: 'Deployment',
            reason: 'Use the requested deployment name.',
          },
        ],
      }
    },
    async ({ bulkWriteCalls, goalId, post, taskMap }) => {
      const instructions =
        'Task 13 is not needed and change task 18 to Deployment.'
      const previewResponse = await post('propose', {
        goalId: String(goalId),
        instructions,
      })
      const preview = await previewResponse.json()
      assert.equal(previewResponse.status, 200)
      assert.deepEqual(
        preview.changes.map(({ action, taskNumber, after }) => ({
          action,
          taskNumber,
          title: after?.title,
        })),
        [
          { action: 'remove', taskNumber: 13, title: undefined },
          { action: 'update', taskNumber: 18, title: 'Deployment' },
        ],
      )
      assert.equal(plannerInput.tasks.length, 25)
      assert.equal(plannerInput.tasks[12].taskNumber, 13)
      assert.equal(bulkWriteCalls(), 0)

      const applyResponse = await post('apply', {
        goalId: String(goalId),
        approvalToken: preview.approvalToken,
      })
      assert.equal(applyResponse.status, 200)
      assert.deepEqual(await applyResponse.json(), {
        success: true,
        appliedChanges: 2,
      })
      assert.equal(bulkWriteCalls(), 1)
      assert.equal(taskMap.has(plannerInput.tasks[12].taskId), false)
      assert.equal(
        taskMap.get(plannerInput.tasks[17].taskId).title,
        'Deployment',
      )
      assert.equal(taskMap.get(plannerInput.tasks[3].taskId).status, 'completed')
    },
  )
})

test('legacy Gemini task-change requests are routed through Cloudflare', async () => {
  let geminiCalls = 0
  let cloudflareCalls = 0
  await withTaskChangeServer(
    async () => {
      geminiCalls += 1
      return { changes: [] }
    },
    async ({ goalId, post, tasks }) => {
      const response = await post('propose', {
        goalId: String(goalId),
        instructions: 'Reschedule task 1.',
        provider: 'gemini',
      })
      assert.equal(response.status, 200)
      assert.equal(geminiCalls, 0)
      assert.equal(cloudflareCalls, 1)
      assert.equal((await response.json()).changes[0].after.dueDate, addDays(todayUtc(), 1))
      assert.equal(tasks[0].dueDate, todayUtc())
    },
    async (input) => {
      cloudflareCalls += 1
      return {
        changes: [
          {
            action: 'reschedule',
            taskId: input.tasks[0].taskId,
            dueDate: addDays(todayUtc(), 1),
            reason: 'Move it to tomorrow.',
          },
        ],
      }
    },
  )
})

test('invalid AI proposals never reach database writes', async () => {
  await withTaskChangeServer(
    async (input) => ({
      changes: [
        {
          action: 'remove',
          taskId: input.tasks[3].taskId,
        },
      ],
    }),
    async ({ bulkWriteCalls, goalId, post, tasks }) => {
      const response = await post('propose', {
        goalId: String(goalId),
        instructions: 'Remove task 4.',
      })
      assert.equal(response.status, 400)
      assert.equal((await response.json()).code, 'COMPLETED_TASK_PROTECTED')
      assert.equal(bulkWriteCalls(), 0)
      assert.equal(tasks[3].status, 'completed')
    },
  )
})

test('task-change proposals support additions and rescheduling', () => {
  const today = todayUtc()
  const tomorrow = addDays(today, 1)
  const tasks = [
    {
      _id: 'pending-id',
      title: 'Existing task',
      status: 'pending',
      dueDate: today,
    },
  ]
  const proposal = validateTaskChangeProposal(
    {
      changes: [
        { action: 'reschedule', taskId: 'pending-id', dueDate: tomorrow },
        { action: 'add', title: 'New task', dueDate: tomorrow },
      ],
    },
    {
      tasks,
      goal: { startDate: today, targetDate: '9999-12-31' },
      currentDate: today,
    },
  )
  assert.deepEqual(
    proposal.changes.map(({ action, before, after }) => ({
      action,
      before: before?.dueDate || null,
      after: after?.dueDate || null,
    })),
    [
      { action: 'reschedule', before: today, after: tomorrow },
      { action: 'add', before: null, after: tomorrow },
    ],
  )
})

test('missed-task rescheduling previews Gemini changes and applies only after approval', async () => {
  let plannerInput
  await withTaskChangeServer(
    async (input) => {
      plannerInput = input
      return {
        changes: [
          {
            action: 'reschedule',
            taskId: input.tasks[0].taskId,
            dueDate: addDays(todayUtc(), 1),
            reason: 'The selected date gives you another day to complete it.',
          },
        ],
      }
    },
    async ({ bulkWriteCalls, goalId, post, taskMap, tasks, today }) => {
      const selectedTask = taskMap.get(String(tasks[0]._id))
      selectedTask.dueDate = addDays(today, -1)
      const requestedDate = addDays(today, 1)
      const previewResponse = await post('reschedule-propose', {
        goalId: String(goalId),
        taskId: String(selectedTask._id),
        newDate: requestedDate,
      })
      const preview = await previewResponse.json()

      assert.equal(previewResponse.status, 200)
      assert.equal(preview.scope, 'selected-task')
      assert.equal(preview.changes.length, 1)
      assert.equal(preview.changes[0].before.dueDate, addDays(today, -1))
      assert.equal(preview.changes[0].after.dueDate, requestedDate)
      assert.equal(preview.unchangedTasks.length, 24)
      assert.equal(plannerInput.rescheduleOnly, true)
      assert.equal(plannerInput.goal.timezone, 'UTC')
      assert.match(plannerInput.instructions, new RegExp(requestedDate))
      assert.equal(bulkWriteCalls(), 0)
      assert.equal(selectedTask.dueDate, addDays(today, -1))

      const applyResponse = await post('apply', {
        goalId: String(goalId),
        approvalToken: preview.approvalToken,
      })
      assert.equal(applyResponse.status, 200)
      assert.equal(bulkWriteCalls(), 1)
      assert.equal(selectedTask.dueDate, requestedDate)
      assert.equal(selectedTask.reminderTime, '09:15')
    },
  )
})

test('missed-task rescheduling rejects invalid dates and changes outside the requested scope', async () => {
  let plannerCalls = 0
  await withTaskChangeServer(
    async (input) => {
      plannerCalls += 1
      return {
        changes: [
          {
            action: 'reschedule',
            taskId: input.tasks[0].taskId,
            dueDate: addDays(todayUtc(), 1),
          },
          {
            action: 'reschedule',
            taskId: input.tasks[1].taskId,
            dueDate: addDays(todayUtc(), 2),
          },
        ],
      }
    },
    async ({ bulkWriteCalls, goalId, post, tasks, today }) => {
      const selectedTask = tasks[0]
      selectedTask.dueDate = addDays(today, -1)
      const invalidDateResponse = await post('reschedule-propose', {
        goalId: String(goalId),
        taskId: String(selectedTask._id),
        newDate: '2027-02-30',
      })
      assert.equal(invalidDateResponse.status, 400)
      assert.equal(plannerCalls, 0)

      const pastDateResponse = await post('reschedule-propose', {
        goalId: String(goalId),
        taskId: String(selectedTask._id),
        newDate: addDays(today, -1),
      })
      assert.equal(pastDateResponse.status, 400)
      assert.equal((await pastDateResponse.json()).code, 'RESCHEDULE_DATE_IN_PAST')
      assert.equal(plannerCalls, 0)

      const invalidScopeResponse = await post('reschedule-propose', {
        goalId: String(goalId),
        taskId: String(selectedTask._id),
        newDate: addDays(today, 1),
      })
      assert.equal(invalidScopeResponse.status, 502)
      assert.equal(
        (await invalidScopeResponse.json()).code,
        'INVALID_RESCHEDULE_PROPOSAL',
      )
      assert.equal(bulkWriteCalls(), 0)
    },
  )
})

test('task-change proposals reject completed-task edits, duplicates, and invalid dates', () => {
  const today = todayUtc()
  const tasks = [
    {
      _id: 'completed-id',
      title: 'Finished task',
      status: 'completed',
      dueDate: today,
    },
    {
      _id: 'pending-id',
      title: 'Existing task',
      status: 'pending',
      dueDate: today,
    },
  ]
  const goal = { startDate: today, targetDate: '9999-12-31' }
  assert.throws(
    () =>
      validateTaskChangeProposal(
        { changes: [{ action: 'remove', taskId: 'completed-id' }] },
        { tasks, goal, currentDate: today },
      ),
    { code: 'COMPLETED_TASK_PROTECTED' },
  )
  assert.throws(
    () =>
      validateTaskChangeProposal(
        {
          changes: [
            {
              action: 'add',
              title: 'existing task',
              dueDate: today,
            },
          ],
        },
        { tasks, goal, currentDate: today },
      ),
    { code: 'DUPLICATE_PROPOSED_TASK' },
  )
  assert.throws(
    () =>
      validateTaskChangeProposal(
        {
          changes: [
            { action: 'reschedule', taskId: 'pending-id', dueDate: '2027-02-30' },
          ],
        },
        { tasks, goal, currentDate: today },
      ),
    { code: 'INVALID_TASK_CHANGE_PROPOSAL' },
  )
})

test('task-change approval tokens reject tampering and stale task lists', async () => {
  await withTaskChangeServer(
    async (input) => ({
      changes: [
        {
          action: 'reschedule',
          taskId: input.tasks[0].taskId,
          dueDate: addDays(input.tasks[0].dueDate, 1),
        },
      ],
    }),
    async ({ bulkWriteCalls, goalId, post, tasks, taskMap }) => {
      const previewResponse = await post('propose', {
        goalId: String(goalId),
        instructions: 'Reschedule task 1.',
      })
      const preview = await previewResponse.json()
      assert.equal(previewResponse.status, 200)

      const [encodedPayload, signature] = preview.approvalToken.split('.')
      const signatureBytes = Buffer.from(signature, 'base64url')
      const signatureAlphabet =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
      const equivalentFinalCharacter = Array.from(signatureAlphabet).find(
        (character) =>
          character !== signature[signature.length - 1] &&
          Buffer.from(
            `${signature.slice(0, -1)}${character}`,
            'base64url',
          ).equals(signatureBytes),
      )
      assert.ok(equivalentFinalCharacter)
      const tamperedToken = `${encodedPayload}.${signature.slice(0, -1)}${equivalentFinalCharacter}`
      const tamperedResponse = await post('apply', {
        goalId: String(goalId),
        approvalToken: tamperedToken,
      })
      assert.equal(tamperedResponse.status, 400)
      assert.equal((await tamperedResponse.json()).code, 'INVALID_TASK_CHANGE_APPROVAL')

      const completedId = String(tasks[3]._id)
      assert.equal(taskMap.get(completedId).status, 'completed')
      taskMap.get(String(tasks[1]._id)).title = 'Changed after preview'
      taskMap.get(String(tasks[1]._id)).updatedAt = new Date()
      const staleResponse = await post('apply', {
        goalId: String(goalId),
        approvalToken: preview.approvalToken,
      })
      assert.equal(staleResponse.status, 409)
      assert.equal((await staleResponse.json()).code, 'TASK_CHANGE_CONFLICT')
      assert.equal(bulkWriteCalls(), 0)
      assert.equal(taskMap.get(completedId).status, 'completed')
    },
  )
})
