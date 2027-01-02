import mongoose from 'mongoose'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import {
  createTaskChangeApprovalToken,
  fingerprintGoal,
  fingerprintTasks,
  verifyTaskChangeApprovalToken,
} from '../services/taskChangeApproval.js'
import {
  generateCloudflareTaskChanges,
  generateGeminiTaskChanges,
} from '../services/taskChangePlanners.js'
import {
  assertProductivityIntent,
  validateTaskNumberReferences,
} from '../validation/aiPlanning.js'
import { validateTaskChangeProposal } from '../validation/taskChanges.js'
import {
  parseDateOnly,
  requireObjectBody,
  requireObjectId,
} from '../validation/resources.js'

const CHANGE_PROVIDERS = new Set(['cloudflare', 'gemini'])
const CHANGEABLE_TASK_FIELDS = ['title', 'description', 'dueDate', 'priority']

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

function parseProposalRequest(body) {
  if (
    Object.keys(body).some(
      (field) => !['goalId', 'instructions', 'provider'].includes(field),
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_FIELD',
      'Only the goal ID, instructions, and AI provider may be provided.',
    )
  }
  if (typeof body.instructions !== 'string' || !body.instructions.trim()) {
    throw new HttpError(
      400,
      'AI_INSTRUCTIONS_REQUIRED',
      'Describe the task changes you want to preview.',
    )
  }
  if (body.instructions.trim().length > 2000) {
    throw new HttpError(
      400,
      'INVALID_AI_INSTRUCTIONS',
      'Instructions must be no longer than 2000 characters.',
    )
  }
  const provider = body.provider ?? 'cloudflare'
  if (typeof provider !== 'string' || !CHANGE_PROVIDERS.has(provider)) {
    throw new HttpError(
      400,
      'INVALID_AI_PROVIDER',
      'Choose Cloudflare AI.',
    )
  }
  return {
    goalId: requireObjectId(body.goalId, 'Goal ID'),
    instructions: body.instructions.trim(),
    provider: 'cloudflare',
  }
}

function parseRescheduleRequest(body) {
  if (
    Object.keys(body).some(
      (field) =>
        !['goalId', 'taskId', 'newDate', 'instructions'].includes(field),
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_FIELD',
      'Only the goal ID, task ID, requested date, and optional instructions may be provided.',
    )
  }
  if (
    body.instructions !== undefined &&
    (typeof body.instructions !== 'string' || body.instructions.length > 2000)
  ) {
    throw new HttpError(
      400,
      'INVALID_RESCHEDULE_INSTRUCTIONS',
      'Instructions must be no longer than 2000 characters.',
    )
  }
  const newDate = parseDateOnly(body.newDate, 'Requested date')
  if (!newDate) {
    throw new HttpError(
      400,
      'INVALID_DATE',
      'A requested date is required.',
    )
  }
  return {
    goalId: requireObjectId(body.goalId, 'Goal ID'),
    taskId: requireObjectId(body.taskId, 'Task ID').toLowerCase(),
    newDate,
    instructions: body.instructions?.trim() || '',
  }
}

function requestsBroaderReschedule(instructions) {
  const normalized = instructions.toLocaleLowerCase()
  if (
    /\b(?:only|just|keep|leave|without|do not|don't)\b.{0,50}\b(?:other|remaining|all|incomplete)\b/.test(
      normalized,
    )
  ) {
    return false
  }
  return (
    /\b(?:replan|adjust|move|reschedule|change|schedule)\b.{0,60}\b(?:other|remaining|all|incomplete)\b/.test(
      normalized,
    ) ||
    /\b(?:other|remaining|all|incomplete)\b.{0,60}\b(?:tasks?|dates?|schedule)\b/.test(
      normalized,
    )
  )
}

function parseApplyRequest(body) {
  if (
    Object.keys(body).some(
      (field) => !['goalId', 'approvalToken'].includes(field),
    )
  ) {
    throw new HttpError(
      400,
      'INVALID_FIELD',
      'Only the goal ID and task-change approval token may be provided.',
    )
  }
  if (typeof body.approvalToken !== 'string') {
    throw new HttpError(
      400,
      'INVALID_TASK_CHANGE_APPROVAL',
      'A valid task-change approval is required.',
    )
  }
  return {
    goalId: requireObjectId(body.goalId, 'Goal ID'),
    approvalToken: body.approvalToken,
  }
}

function orderedTaskQuery(ownerId, goalId) {
  return Task.find({ owner: ownerId, goalId })
    .sort({ dueDate: 1, createdAt: 1, _id: 1 })
    .lean()
}

function buildBulkOperations(operations, tasks, ownerId, goalId) {
  const tasksById = new Map(tasks.map((task) => [String(task._id), task]))
  return operations.map((operation) => {
    if (operation.action === 'add') {
      return {
        insertOne: {
          document: {
            owner: ownerId,
            goalId,
            title: operation.title,
            description: operation.description,
            dueDate: operation.dueDate,
            priority: operation.priority,
            status: 'pending',
            completedAt: null,
          },
        },
      }
    }

    const currentTask = tasksById.get(operation.taskId)
    const filter = {
      _id: currentTask._id,
      owner: ownerId,
      goalId,
      status: 'pending',
      updatedAt: currentTask.updatedAt,
    }
    if (operation.action === 'remove') {
      return { deleteOne: { filter } }
    }

    const update = Object.fromEntries(
      CHANGEABLE_TASK_FIELDS
        .filter((field) => Object.hasOwn(operation, field))
        .map((field) => [field, operation[field]]),
    )
    return { updateOne: { filter, update: { $set: update } } }
  })
}

function requireAllWritesMatched(result, expectedCount) {
  const matchedCount = result.matchedCount ?? result.nMatched ?? 0
  const deletedCount = result.deletedCount ?? result.nRemoved ?? 0
  const insertedCount = result.insertedCount ?? result.nInserted ?? 0
  if (matchedCount + deletedCount + insertedCount !== expectedCount) {
    throw new HttpError(
      409,
      'TASK_CHANGE_CONFLICT',
      'The task list changed before the proposal could be applied. Request a new preview.',
    )
  }
}

export function createTaskChangesRouter(
  config,
  {
    generateGeminiChanges = generateGeminiTaskChanges,
    generateCloudflareChanges = generateCloudflareTaskChanges,
    now = () => new Date(),
  } = {},
) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))
  const requireCsrf = createCsrfProtection(config.clientOrigin)

  router.post(
    '/reschedule-propose',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    requireCsrf,
    async (request, response) => {
      const { goalId, taskId, newDate, instructions } = parseRescheduleRequest(
        requireObjectBody(request.body),
      )
      const ownerId = request.authUser.id
      const currentDate = currentDateInTimezone(request.authUser.timezone)
      if (newDate < currentDate) {
        throw new HttpError(
          400,
          'RESCHEDULE_DATE_IN_PAST',
          'Choose today or a future date.',
        )
      }

      const goal = await Goal.findOne({ _id: goalId, owner: ownerId }).lean()
      if (!goal) {
        throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
      }
      const earliestAllowedDate =
        goal.startDate && goal.startDate > currentDate
          ? goal.startDate
          : currentDate
      if (newDate < earliestAllowedDate) {
        throw new HttpError(
          400,
          'RESCHEDULE_DATE_BEFORE_GOAL_START',
          'Choose a date on or after this goal’s remaining schedule begins.',
        )
      }
      if (goal.targetDate && newDate > goal.targetDate) {
        throw new HttpError(
          400,
          'RESCHEDULE_DATE_AFTER_DEADLINE',
          'Choose a date on or before the goal deadline.',
        )
      }
      const tasks = await orderedTaskQuery(ownerId, goal._id)
      const selectedTask = tasks.find((task) => String(task._id) === taskId)
      if (
        !selectedTask ||
        selectedTask.status !== 'pending' ||
        !selectedTask.dueDate ||
        selectedTask.dueDate >= currentDate
      ) {
        throw new HttpError(
          400,
          'TASK_NOT_OVERDUE',
          'Only an incomplete overdue task in this goal can be rescheduled with AI.',
        )
      }

      const taskNumber = tasks.findIndex(
        (task) => String(task._id) === taskId,
      ) + 1
      const allowOtherTasks = requestsBroaderReschedule(instructions)
      const scopeInstructions = [
        `Reschedule task ${taskNumber} (ID ${taskId}) to exactly ${newDate}.`,
        allowOtherTasks
          ? 'The user explicitly asked to replan other incomplete tasks. Propose reasonable date changes only where appropriate.'
          : 'By default, change only the selected task. Do not change any other task.',
        'Only use reschedule actions. Never add or remove tasks, change task content, modify completed tasks, or change the goal deadline.',
        'Preserve existing task IDs and task order. Stay within the goal deadline when one exists.',
        instructions ? `Additional user instructions: ${instructions}` : '',
      ]
        .filter(Boolean)
        .join('\n')
      const result = await generateGeminiChanges({
        instructions: scopeInstructions,
        rescheduleOnly: true,
        goal: {
          title: goal.title,
          description: goal.description,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
          timezone: request.authUser.timezone || 'UTC',
        },
        tasks: tasks.map((task, index) => ({
          taskNumber: index + 1,
          taskId: String(task._id),
          title: task.title,
          description: task.description,
          dueDate: task.dueDate,
          reminderTime: task.reminderTime || null,
          status: task.status,
          priority: task.priority,
        })),
      })
      const { operations, changes } = validateTaskChangeProposal(result, {
        tasks,
        goal,
        currentDate,
      })
      const hasExplainedChanges = operations.every(
        (operation) =>
          typeof operation.reason === 'string' && operation.reason.length > 0,
      )
      const conflictTerms = /\b(conflict|overlap|deadline|dependency)\b/i
      const hasExplainedConflictRecommendation =
        operations.length > 1 &&
        operations
          .filter((operation) => operation.taskId !== taskId)
          .every((operation) => conflictTerms.test(operation.reason || ''))
      if (
        operations.some((operation) => operation.action !== 'reschedule') ||
        !operations.some(
          (operation) =>
            operation.taskId === taskId && operation.dueDate === newDate,
        ) ||
        !hasExplainedChanges ||
        (!allowOtherTasks &&
          operations.length !== 1 &&
          !hasExplainedConflictRecommendation)
      ) {
        throw new HttpError(
          502,
          'INVALID_RESCHEDULE_PROPOSAL',
          'The AI returned a proposal that did not follow your rescheduling request. Please try again.',
        )
      }

      const approvalToken = createTaskChangeApprovalToken(
        {
          ownerId,
          goalId: goal._id,
          goal,
          tasks,
          operations: operations.map(
            ({ taskNumber: _taskNumber, ...operation }) => operation,
          ),
          now: now().getTime(),
        },
        config.jwtSecret,
      )
      const changedTaskIds = new Set(
        operations.map((operation) => operation.taskId),
      )
      const unchangedTasks = tasks
        .filter((task) => !changedTaskIds.has(String(task._id)))
        .map((task, index) => ({
          taskNumber: index + 1,
          taskId: String(task._id),
          title: task.title,
          dueDate: task.dueDate,
        }))
      const conflicts = operations
        .filter((operation) => conflictTerms.test(operation.reason || ''))
        .map((operation) => ({
          taskId: operation.taskId,
          taskTitle: tasks.find(
            (task) => String(task._id) === operation.taskId,
          ).title,
          explanation: operation.reason,
        }))

      return response.status(200).json({
        success: true,
        changes,
        unchangedTasks,
        conflicts,
        scope: operations.length === 1 ? 'selected-task' : 'multiple-tasks',
        approvalToken,
      })
    },
  )

  router.post(
    '/propose',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    requireCsrf,
    async (request, response) => {
      const body = requireObjectBody(request.body)
      const { goalId, instructions, provider } = parseProposalRequest(body)
      assertProductivityIntent(instructions)

      const ownerId = request.authUser.id
      const goal = await Goal.findOne({ _id: goalId, owner: ownerId }).lean()
      if (!goal) {
        throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
      }
      if (!goal.targetDate) {
        throw new HttpError(
          400,
          'GOAL_TARGET_DATE_REQUIRED',
          'Add a target date to this goal before changing its tasks.',
        )
      }

      const tasks = await orderedTaskQuery(ownerId, goal._id)
      const requestedTaskNumbers = validateTaskNumberReferences(
        instructions,
        tasks,
      )
      const currentDate = currentDateInTimezone(request.authUser.timezone)
      const planner = generateCloudflareChanges
      const result = await planner({
        instructions,
        goal: {
          title: goal.title,
          description: goal.description,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
        },
        tasks: tasks.map((task, index) => ({
          taskNumber: index + 1,
          taskId: String(task._id),
          title: task.title,
          description: task.description,
          dueDate: task.dueDate,
          reminderTime: task.reminderTime || null,
          status: task.status,
          priority: task.priority,
        })),
      })
      const { operations, changes } = validateTaskChangeProposal(result, {
        tasks,
        goal,
        currentDate,
        requestedTaskNumbers,
      })
      const approvalToken = createTaskChangeApprovalToken(
        {
          ownerId,
          goalId: goal._id,
          goal,
          tasks,
          operations: operations.map(({ taskNumber, ...operation }) => operation),
          now: now().getTime(),
        },
        config.jwtSecret,
      )

      return response.status(200).json({
        success: true,
        changes,
        approvalToken,
      })
    },
  )

  router.post('/apply', requireCsrf, async (request, response) => {
    const { goalId, approvalToken } = parseApplyRequest(
      requireObjectBody(request.body),
    )
    const proposal = verifyTaskChangeApprovalToken(
      approvalToken,
      config.jwtSecret,
      now().getTime(),
    )
    const ownerId = request.authUser.id
    if (
      proposal.ownerId !== String(ownerId) ||
      proposal.goalId !== String(goalId)
    ) {
      throw new HttpError(
        403,
        'TASK_CHANGE_APPROVAL_FORBIDDEN',
        'This task-change approval does not belong to this account and goal.',
      )
    }

    const goal = await Goal.findOne({ _id: goalId, owner: ownerId }).lean()
    if (!goal) {
      throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
    }
    if (fingerprintGoal(goal) !== proposal.goalFingerprint) {
      throw new HttpError(
        409,
        'TASK_CHANGE_CONFLICT',
        'The goal changed after this preview. Request a new preview.',
      )
    }

    const tasks = await orderedTaskQuery(ownerId, goal._id)
    if (fingerprintTasks(tasks) !== proposal.taskFingerprint) {
      throw new HttpError(
        409,
        'TASK_CHANGE_CONFLICT',
        'The task list changed after this preview. Request a new preview.',
      )
    }

    const currentDate = currentDateInTimezone(request.authUser.timezone)
    const { operations, changes } = validateTaskChangeProposal(
      { changes: proposal.operations },
      { tasks, goal, currentDate },
    )
    const writeOperations = buildBulkOperations(
      operations,
      tasks,
      ownerId,
      goal._id,
    )
    const session = await mongoose.startSession()
    try {
      await session.withTransaction(async () => {
        const result = await Task.bulkWrite(writeOperations, {
          ordered: true,
          session,
        })
        requireAllWritesMatched(result, writeOperations.length)
      })
    } finally {
      await session.endSession()
    }

    return response.status(200).json({
      success: true,
      appliedChanges: changes.length,
    })
  })

  return router
}
