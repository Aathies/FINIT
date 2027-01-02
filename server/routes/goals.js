import mongoose from 'mongoose'
import { Router } from 'express'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import Goal from '../models/Goal.js'
import IndividualTaskReminderDelivery from '../models/IndividualTaskReminderDelivery.js'
import Task from '../models/Task.js'
import { parseGoalFields, requireObjectId } from '../validation/resources.js'

function serializeTask(task) {
  return {
    id: String(task._id),
    goalId: task.goalId ? String(task.goalId) : null,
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

function serializeGoal(goal, counts = { completed: 0, total: 0 }) {
  return {
    id: String(goal._id),
    title: goal.title,
    description: goal.description,
    startDate: goal.startDate,
    targetDate: goal.targetDate,
    status: goal.status,
    completedTaskCount: counts.completed,
    totalTaskCount: counts.total,
    progress: counts.total ? Math.round((counts.completed / counts.total) * 100) : 0,
    createdAt: goal.createdAt,
    updatedAt: goal.updatedAt,
  }
}

async function getProgressCounts(ownerId, goalIds) {
  if (goalIds.length === 0) {
    return new Map()
  }

  const rows = await Task.aggregate([
    {
      $match: {
        owner: new mongoose.Types.ObjectId(ownerId),
        goalId: { $in: goalIds.map((id) => new mongoose.Types.ObjectId(id)) },
      },
    },
    {
      $group: {
        _id: '$goalId',
        total: { $sum: 1 },
        completed: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
        },
      },
    },
  ])

  return new Map(
    rows.map((row) => [
      String(row._id),
      { completed: row.completed, total: row.total },
    ]),
  )
}

export function createGoalsRouter(
  config,
  { IndividualDeliveryModel = IndividualTaskReminderDelivery } = {},
) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))
  const requireCsrf = createCsrfProtection(config.clientOrigin)

  router.get('/', async (request, response) => {
    const ownerId = request.authUser.id
    const goals = await Goal.find({ owner: ownerId }).sort({ updatedAt: -1 }).lean()
    const counts = await getProgressCounts(
      ownerId,
      goals.map((goal) => String(goal._id)),
    )

    return response.status(200).json({
      success: true,
      goals: goals.map((goal) => serializeGoal(goal, counts.get(String(goal._id)))),
    })
  })

  router.post('/', requireCsrf, async (request, response) => {
    const fields = parseGoalFields(request.body, { creating: true })
    const goal = await Goal.create({ ...fields, owner: request.authUser.id })
    return response.status(201).json({ success: true, goal: serializeGoal(goal) })
  })

  router.get('/:id', async (request, response) => {
    const id = requireObjectId(request.params.id)
    const ownerId = request.authUser.id
    const goal = await Goal.findOne({ _id: id, owner: ownerId }).lean()
    if (!goal) {
      throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
    }

    const [counts, tasks] = await Promise.all([
      getProgressCounts(ownerId, [String(goal._id)]),
      Task.find({ owner: ownerId, goalId: goal._id })
        .sort({ dueDate: 1, createdAt: 1, _id: 1 })
        .lean(),
    ])

    return response.status(200).json({
      success: true,
      goal: serializeGoal(goal, counts.get(String(goal._id))),
      tasks: tasks.map(serializeTask),
    })
  })

  router.put('/:id', requireCsrf, async (request, response) => {
    const id = requireObjectId(request.params.id)
    const goal = await Goal.findOne({ _id: id, owner: request.authUser.id })
    if (!goal) {
      throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
    }

    const fields = parseGoalFields(request.body, { current: goal })
    Object.assign(goal, fields)
    await goal.save()

    const counts = await getProgressCounts(request.authUser.id, [String(goal._id)])
    return response.status(200).json({
      success: true,
      goal: serializeGoal(goal, counts.get(String(goal._id))),
    })
  })

  router.delete('/:id', requireCsrf, async (request, response) => {
    const id = requireObjectId(request.params.id)
    const ownerId = request.authUser.id
    const goal = await Goal.findOne({ _id: id, owner: ownerId })
    if (!goal) {
      throw new HttpError(404, 'GOAL_NOT_FOUND', 'Goal was not found.')
    }

    const taskIds = await Task.find({ owner: ownerId, goalId: goal._id })
      .select('_id')
      .lean()
    let deletedTaskCount = 0
    let deletedReminderDeliveryCount = 0
    const deleteGoalData = async (session) => {
      const options = session ? { session } : {}
      if (taskIds.length) {
        const reminderResult = await IndividualDeliveryModel.deleteMany(
          {
            userId: ownerId,
            taskId: { $in: taskIds.map((task) => task._id) },
          },
          options,
        )
        deletedReminderDeliveryCount = reminderResult.deletedCount
      }
      const taskResult = await Task.deleteMany(
        { owner: ownerId, goalId: goal._id },
        options,
      )
      deletedTaskCount = taskResult.deletedCount
      const result = await Goal.deleteOne(
        { _id: goal._id, owner: ownerId },
        options,
      )
      if (result.deletedCount !== 1) {
        throw new HttpError(
          409,
          'GOAL_DELETE_CONFLICT',
          'The goal changed before it could be deleted. Please try again.',
        )
      }
      return {
        deletedReminderDeliveryCount,
        deletedTaskCount,
      }
    }

    let session
    let deletionSummary
    try {
      session = await mongoose.startSession()
      deletionSummary = await session.withTransaction(() =>
        deleteGoalData(session),
      )
    } catch (error) {
      const transactionUnsupported =
        error?.code === 20 ||
        error?.code === 303 ||
        error?.codeName === 'IllegalOperation' ||
        /Transaction numbers are only allowed|transactions are not supported/i.test(
          error?.message || '',
        )
      if (!transactionUnsupported) {
        throw error
      }

      deletionSummary = await deleteGoalData()
    } finally {
      if (session) {
        await session.endSession()
      }
    }

    return response.status(200).json({
      success: true,
      deletedGoalId: String(goal._id),
      ...deletionSummary,
    })
  })

  return router
}
