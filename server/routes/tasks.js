import { Router } from 'express'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import {
  escapeSearchTerm,
  parseDateOnly,
  parseTaskFields,
  requireObjectId,
} from '../validation/resources.js'

const SORT_FIELDS = new Set(['createdAt', 'dueDate', 'priority', 'title'])
const TASK_STATUSES = new Set(['pending', 'completed'])
const TASK_PRIORITIES = new Set(['low', 'medium', 'high'])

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

async function validateGoalOwnership(goalId, ownerId) {
  if (goalId === null || goalId === undefined) {
    return
  }
  const goalExists = await Goal.exists({ _id: goalId, owner: ownerId })
  if (!goalExists) {
    throw new HttpError(404, 'GOAL_NOT_FOUND', 'The selected goal was not found.')
  }
}

function parseFilters(query) {
  const filter = {}
  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !TASK_STATUSES.has(query.status)) {
      throw new HttpError(400, 'INVALID_STATUS', 'Task status filter is invalid.')
    }
    filter.status = query.status
  }
  if (query.priority !== undefined) {
    if (typeof query.priority !== 'string' || !TASK_PRIORITIES.has(query.priority)) {
      throw new HttpError(400, 'INVALID_PRIORITY', 'Priority filter is invalid.')
    }
    filter.priority = query.priority
  }
  if (query.goalId !== undefined) {
    filter.goalId =
      query.goalId === 'none' ? null : requireObjectId(query.goalId, 'Goal ID')
  }
  if (query.dueDate !== undefined) {
    filter.dueDate = parseDateOnly(query.dueDate, 'Due date')
  }
  if (query.search !== undefined) {
    if (typeof query.search !== 'string' || query.search.length > 100) {
      throw new HttpError(400, 'INVALID_SEARCH', 'Search must be 100 characters or fewer.')
    }
    const term = query.search.trim()
    if (term) {
      const expression = new RegExp(escapeSearchTerm(term), 'i')
      filter.$or = [{ title: expression }, { description: expression }]
    }
  }

  const sortField = query.sort === undefined ? 'dueDate' : query.sort
  if (typeof sortField !== 'string' || !SORT_FIELDS.has(sortField)) {
    throw new HttpError(400, 'INVALID_SORT', 'Task sort field is invalid.')
  }
  const order = query.order === undefined ? 'asc' : query.order
  if (order !== 'asc' && order !== 'desc') {
    throw new HttpError(400, 'INVALID_SORT', 'Task sort order is invalid.')
  }

  return {
    filter,
    sort: { [sortField]: order === 'asc' ? 1 : -1, createdAt: -1 },
  }
}

export function createTasksRouter(config) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))
  const requireCsrf = createCsrfProtection(config.clientOrigin)

  router.get('/', async (request, response) => {
    const { filter, sort } = parseFilters(request.query)
    const tasks = await Task.find({ ...filter, owner: request.authUser.id })
      .sort(sort)
      .lean()
    return response.status(200).json({
      success: true,
      tasks: tasks.map(serializeTask),
    })
  })

  router.post('/', requireCsrf, async (request, response) => {
    const fields = parseTaskFields(request.body, { creating: true })
    await validateGoalOwnership(fields.goalId, request.authUser.id)
    const status = fields.status || 'pending'
    const task = await Task.create({
      ...fields,
      owner: request.authUser.id,
      completedAt: status === 'completed' ? new Date() : null,
    })
    return response.status(201).json({ success: true, task: serializeTask(task) })
  })

  router.get('/:id', async (request, response) => {
    const id = requireObjectId(request.params.id)
    const task = await Task.findOne({
      _id: id,
      owner: request.authUser.id,
    }).lean()
    if (!task) {
      throw new HttpError(404, 'TASK_NOT_FOUND', 'Task was not found.')
    }
    return response.status(200).json({ success: true, task: serializeTask(task) })
  })

  router.put('/:id', requireCsrf, async (request, response) => {
    const id = requireObjectId(request.params.id)
    const task = await Task.findOne({ _id: id, owner: request.authUser.id })
    if (!task) {
      throw new HttpError(404, 'TASK_NOT_FOUND', 'Task was not found.')
    }

    const fields = parseTaskFields(request.body, { current: task })
    await validateGoalOwnership(fields.goalId, request.authUser.id)
    const previousStatus = task.status
    Object.assign(task, fields)
    if (fields.status === 'pending') {
      task.completedAt = null
    } else if (fields.status === 'completed' && previousStatus !== 'completed') {
      task.completedAt = new Date()
    } else if (fields.status === 'completed' && !task.completedAt) {
      task.completedAt = new Date()
    }
    await task.save()

    return response.status(200).json({ success: true, task: serializeTask(task) })
  })

  async function setTaskStatus(request, response, status) {
    const id = requireObjectId(request.params.id)
    const task = await Task.findOne({ _id: id, owner: request.authUser.id })
    if (!task) {
      throw new HttpError(404, 'TASK_NOT_FOUND', 'Task was not found.')
    }

    task.status = status
    task.completedAt = status === 'completed' ? new Date() : null
    await task.save()
    return response.status(200).json({ success: true, task: serializeTask(task) })
  }

  router.patch('/:id/complete', requireCsrf, (request, response) =>
    setTaskStatus(request, response, 'completed'),
  )
  router.patch('/:id/undo', requireCsrf, (request, response) =>
    setTaskStatus(request, response, 'pending'),
  )

  router.delete('/:id', requireCsrf, async (request, response) => {
    const id = requireObjectId(request.params.id)
    const task = await Task.findOne({ _id: id, owner: request.authUser.id })
    if (!task) {
      throw new HttpError(404, 'TASK_NOT_FOUND', 'Task was not found.')
    }
    await task.deleteOne()
    return response.status(200).json({ success: true })
  })

  return router
}
