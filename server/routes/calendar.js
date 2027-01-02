import { Router } from 'express'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import { getEffectiveTimezone } from '../utils/timezone.js'
import { requireObjectId } from '../validation/resources.js'
import { buildCalendar } from '../services/calendarExport.js'

function calendarFilename(goal) {
  if (!goal) {
    return 'finit-calendar.ics'
  }

  const slug = goal.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)

  return `finit-${slug || 'goal'}.ics`
}

export function createCalendarRouter(config) {
  const router = Router()
  router.use(createAuthenticationMiddleware(config))

  router.get('/export.ics', async (request, response) => {
    const unknownQuery = Object.keys(request.query).find((key) => key !== 'goalId')
    if (unknownQuery) {
      throw new HttpError(400, 'INVALID_QUERY', 'Calendar export options are invalid.')
    }

    const ownerId = request.authUser.id
    const goalId =
      request.query.goalId === undefined
        ? null
        : requireObjectId(request.query.goalId, 'Goal ID')
    let selectedGoal = null

    if (goalId) {
      selectedGoal = await Goal.findOne({ _id: goalId, owner: ownerId }).lean()
      if (!selectedGoal) {
        throw new HttpError(404, 'GOAL_NOT_FOUND', 'The selected goal was not found.')
      }
    }

    const taskFilter = { owner: ownerId, dueDate: { $type: 'string' } }
    const tasks = await Task.find(
      selectedGoal ? { ...taskFilter, goalId: selectedGoal._id } : taskFilter,
    )
      .sort({ dueDate: 1, _id: 1 })
      .lean()

    const goals = selectedGoal
      ? [selectedGoal]
      : await Goal.find({ owner: ownerId, targetDate: { $type: 'string' } })
          .sort({ targetDate: 1, _id: 1 })
          .lean()

    const content = buildCalendar({
      goals,
      ownerId,
      tasks,
      timezone: getEffectiveTimezone(request.authUser.timezone),
    })

    response.set({
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${calendarFilename(selectedGoal)}"`,
      'Content-Type': 'text/calendar; charset=utf-8',
    })
    return response.status(200).send(content)
  })

  return router
}
