import mongoose from 'mongoose'
import { performance } from 'node:perf_hooks'
import { Router } from 'express'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import { generateGoalPlan } from '../services/geminiPlanner.js'
import { generateConstrainedPlan } from '../services/generateConstrainedPlan.js'
import {
  parseTaskPlanRequest,
  validateTaskPlanReplay,
  validateRequestedTaskPositions,
} from '../validation/aiPlanning.js'
import { requireObjectBody, requireObjectId } from '../validation/resources.js'
import { validateGeneratedTasks } from '../validation/aiPlan.js'

const IDEMPOTENCY_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function currentDateInTimezone(timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function serializeTask(task) {
  return {
    id: String(task._id),
    goalId: String(task.goalId),
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    reminderTime: task.reminderTime || null,
    status: task.status,
    priority: task.priority,
    completedAt: task.completedAt,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  }
}

function requirePlanRequest(request) {
  const body = requireObjectBody(request.body)
  if (
    Object.keys(body).some(
      (field) => !['goalId', 'taskCount', 'instructions'].includes(field),
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_FIELD',
      'Only the goal ID, task count, and instructions may be provided for an AI plan request.',
    )
  }
  if (body.goalId === undefined) {
    throw new HttpError(400, 'GOAL_ID_REQUIRED', 'A goal ID is required.')
  }

  const idempotencyKey = request.get('Idempotency-Key')
  if (
    typeof idempotencyKey !== 'string' ||
    !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)
  ) {
    throw new HttpError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      'A valid Idempotency-Key is required.',
    )
  }

  return {
    goalId: requireObjectId(body.goalId, 'Goal ID'),
    idempotencyKey,
    ...parseTaskPlanRequest(body),
  }
}

async function findGeneratedTasks(ownerId, goalId, idempotencyKey) {
  return Task.find({
    owner: ownerId,
    goalId,
    planRequestId: idempotencyKey,
  })
    .select('+planRequestId +planTaskIndex')
    .sort({ planTaskIndex: 1 })
    .lean()
}

export function createAiRouter(
  config,
  {
    generatePlan = generateGoalPlan,
    logTiming = (message) => console.info(message),
  } = {},
) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))
  const requireCsrf = createCsrfProtection(config.clientOrigin)

  router.post('/generate-plan', requireCsrf, async (request, response) => {
    const startedAt = performance.now()
    const timings = { gemini: 0, validation: 0, mongodb: 0 }
    try {
      return await handleGeneratePlan(request, response, generatePlan, timings)
    } finally {
      const total = Math.round(performance.now() - startedAt)
      logTiming(
        `AI planner timing: Gemini: ${timings.gemini}ms, Validation: ${timings.validation}ms, MongoDB: ${timings.mongodb}ms, Total: ${total}ms`,
      )
    }
  })

  return router
}

async function handleGeneratePlan(request, response, generatePlan, timings) {
  const {
    goalId,
    idempotencyKey,
    taskCount,
    instructions,
    positionedTasks,
  } = requirePlanRequest(request)
  const ownerId = request.authUser.id
  const goal = await Goal.findOne({ _id: goalId, owner: ownerId }).lean()
  if (!goal) {
    throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
  }

  const existingGeneration = await findGeneratedTasks(
    ownerId,
    goal._id,
    idempotencyKey,
  )
  if (existingGeneration.length) {
    validateTaskPlanReplay(existingGeneration, { taskCount, positionedTasks })
    return response.status(200).json({
      success: true,
      replayed: true,
      tasks: existingGeneration.map(serializeTask),
    })
  }

  const currentDate = currentDateInTimezone(request.authUser.timezone)
  if (!goal.targetDate) {
    throw new HttpError(
      400,
      'GOAL_TARGET_DATE_REQUIRED',
      'Add a target date to this goal before generating a plan.',
    )
  }

  const planningStartDate =
    goal.startDate && goal.startDate > currentDate
      ? goal.startDate
      : currentDate
  if (planningStartDate > goal.targetDate) {
    throw new HttpError(
      400,
      'GOAL_PERIOD_PASSED',
      'This goal has no remaining planning period. Update its target date first.',
    )
  }

  const existingTasks = await Task.find({ owner: ownerId, goalId: goal._id })
    .select('title dueDate status')
    .sort({ dueDate: 1, createdAt: 1 })
    .lean()
  validateRequestedTaskPositions(positionedTasks, existingTasks)

  const generatedTasks = await generateConstrainedPlan({
    generatePlan: async (context) => {
      const attemptStartedAt = performance.now()
      try {
        return await generatePlan(context)
      } finally {
        timings.gemini += Math.round(performance.now() - attemptStartedAt)
      }
    },
    context: {
      goal: {
        title: goal.title,
        description: goal.description,
        startDate: goal.startDate,
        targetDate: goal.targetDate,
        status: goal.status,
      },
      currentDate,
      planningStartDate,
      timezone: request.authUser.timezone || 'UTC',
      existingTasks: existingTasks.slice(0, 20).map(
        ({ title, dueDate, status }) => ({ title, dueDate, status }),
      ),
      ...(taskCount === undefined ? {} : { taskCount }),
      ...(positionedTasks.length ? { positionedTasks } : {}),
      ...(instructions ? { instructions } : {}),
    },
    validate: (result) => {
      const validationStartedAt = performance.now()
      try {
        return validateGeneratedTasks(result, {
          startDate: planningStartDate,
          currentDate,
          targetDate: goal.targetDate,
          existingTasks,
          taskCount,
          positionedTasks,
        })
      } finally {
        timings.validation += Math.round(
          performance.now() - validationStartedAt,
        )
      }
    },
  })

  let session
  let savedTasks
  const persistenceStartedAt = performance.now()
  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      savedTasks = await Task.insertMany(
        generatedTasks.map((task, index) => ({
          ...task,
          owner: ownerId,
          goalId: goal._id,
          planRequestId: idempotencyKey,
          planTaskIndex: index,
        })),
        { ordered: true, session },
      )
    })
  } catch (error) {
    if (error?.code === 11000) {
      const concurrentGeneration = await findGeneratedTasks(
        ownerId,
        goal._id,
        idempotencyKey,
      )
      if (concurrentGeneration.length) {
        return response.status(200).json({
          success: true,
          replayed: true,
          tasks: concurrentGeneration.map(serializeTask),
        })
      }
    }
    throw new HttpError(
      500,
      'TASK_SAVE_FAILED',
      'The generated tasks could not be saved. Please try again.',
    )
  } finally {
    timings.mongodb = Math.round(performance.now() - persistenceStartedAt)
    if (session) {
      await session.endSession()
    }
  }

  return response.status(201).json({
    success: true,
    replayed: false,
    tasks: savedTasks.map(serializeTask),
  })
}
