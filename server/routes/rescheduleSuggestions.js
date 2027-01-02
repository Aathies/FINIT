import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import Task from '../models/Task.js'
import { suggestReschedules } from '../services/geminiRescheduleSuggester.js'
import { requireObjectBody, requireObjectId } from '../validation/resources.js'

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

export function createRescheduleSuggestionsRouter(
  config,
  { suggest = suggestReschedules } = {},
) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))
  const requireCsrf = createCsrfProtection(config.clientOrigin)

  router.post(
    '/',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    requireCsrf,
    async (request, response) => {
      const body = requireObjectBody(request.body)
      if (
        Object.keys(body).some((field) => field !== 'taskIds') ||
        !Array.isArray(body.taskIds) ||
        body.taskIds.length < 1 ||
        body.taskIds.length > 10
      ) {
        throw new HttpError(
          400,
          'INVALID_TASK_IDS',
          'Select between one and ten overdue tasks.',
        )
      }

      const taskIds = body.taskIds.map((taskId) =>
        requireObjectId(taskId, 'Task ID'),
      )
      if (new Set(taskIds).size !== taskIds.length) {
        throw new HttpError(
          400,
          'INVALID_TASK_IDS',
          'Task IDs must be unique.',
        )
      }

      const today = currentDateInTimezone(request.authUser.timezone)
      const tasks = await Task.find({
        _id: { $in: taskIds },
        owner: request.authUser.id,
        status: 'pending',
        dueDate: { $lt: today },
      })
        .select('_id title dueDate')
        .lean()

      if (tasks.length !== taskIds.length) {
        throw new HttpError(
          400,
          'INVALID_OVERDUE_TASKS',
          'One or more selected tasks are no longer overdue.',
        )
      }

      const suggestions = await suggest({
        today,
        timezone: request.authUser.timezone || 'UTC',
        tasks: tasks.map((task) => ({
          taskId: String(task._id),
          title: task.title,
          dueDate: task.dueDate,
        })),
      })
      return response.status(200).json({ success: true, suggestions })
    },
  )

  return router
}
