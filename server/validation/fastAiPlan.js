import { HttpError } from '../errors/HttpError.js'
import { MAX_FAST_GENERATED_TASKS } from '../services/cloudflarePlanner.js'
import { parseDateOnly } from './resources.js'

function invalidPlan() {
  return new HttpError(
    502,
    'CLOUDFLARE_INVALID_RESPONSE',
    'Fast AI Generator returned tasks that do not fit this goal. Please try again.',
  )
}

export function validateFastGeneratedTasks(
  result,
  { startDate, currentDate, targetDate, existingTasks = [] },
) {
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

  const titles = new Set(
    existingTasks.map((task) => task.title.trim().toLocaleLowerCase()),
  )
  return result.tasks.map((task) => {
    if (
      !task ||
      typeof task !== 'object' ||
      Array.isArray(task) ||
      Object.keys(task).length !== 2 ||
      Object.keys(task).some((field) => !['title', 'date'].includes(field)) ||
      typeof task.title !== 'string' ||
      !task.title.trim() ||
      task.title.trim().length > 160 ||
      typeof task.date !== 'string'
    ) {
      throw invalidPlan()
    }

    let date
    try {
      date = parseDateOnly(task.date, 'Task date')
    } catch {
      throw invalidPlan()
    }

    const title = task.title.trim()
    const normalizedTitle = title.toLocaleLowerCase()
    if (
      date < startDate ||
      date < currentDate ||
      date > targetDate ||
      titles.has(normalizedTitle)
    ) {
      throw invalidPlan()
    }
    titles.add(normalizedTitle)

    return { title, dueDate: date }
  }).sort((first, second) => first.dueDate.localeCompare(second.dueDate))
}
