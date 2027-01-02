import { HttpError } from '../errors/HttpError.js'
import { MAX_FAST_GENERATED_TASKS } from '../services/cloudflarePlanner.js'
import {
  createExistingTaskTitleSet,
  validateGeneratedTaskTitleAndDate,
  validateTaskPlanConstraints,
} from './aiPlanning.js'

function invalidPlan() {
  return new HttpError(
    502,
    'CLOUDFLARE_INVALID_RESPONSE',
    'Generate AI Plan returned tasks that do not fit this goal. Please try again.',
  )
}

export function validateFastGeneratedTasks(
  result,
  {
    startDate,
    currentDate,
    targetDate,
    existingTasks = [],
    taskCount,
    positionedTasks,
  },
) {
  if (
    Array.isArray(result?.tasks) &&
    taskCount !== undefined &&
    result.tasks.length !== taskCount
  ) {
    validateTaskPlanConstraints(result.tasks, { taskCount })
  }

  if (
    !result ||
    typeof result !== 'object' ||
    Array.isArray(result) ||
    Object.keys(result).length !== 1 ||
    !Array.isArray(result.tasks) ||
    result.tasks.length < 1 ||
    result.tasks.length > MAX_FAST_GENERATED_TASKS
  ) {
    throw invalidPlan()
  }

  const titles = createExistingTaskTitleSet(existingTasks)
  const tasks = result.tasks.map((task) => {
    if (
      !task ||
      typeof task !== 'object' ||
      Array.isArray(task) ||
      Object.keys(task).length !== 2 ||
      Object.keys(task).some((field) => !['title', 'date'].includes(field)) ||
      typeof task.date !== 'string'
    ) {
      throw invalidPlan()
    }

    return validateGeneratedTaskTitleAndDate(task, {
      startDate,
      currentDate,
      targetDate,
      titles,
      invalidPlan: () => {
        throw invalidPlan()
      },
    })
  }).sort((first, second) => first.dueDate.localeCompare(second.dueDate))
  return validateTaskPlanConstraints(tasks, { taskCount, positionedTasks })
}
