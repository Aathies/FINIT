import { HttpError } from '../errors/HttpError.js'
import { MAX_GENERATED_TASKS } from '../services/geminiPlanner.js'
import {
  createExistingTaskTitleSet,
  validateGeneratedTaskTitleAndDate,
  validateTaskPlanConstraints,
} from './aiPlanning.js'

const TASK_PRIORITIES = new Set(['low', 'medium', 'high'])
const TASK_FIELDS = new Set(['title', 'description', 'date', 'priority'])

function invalidPlan() {
  return new HttpError(
    502,
    'INVALID_GENERATED_PLAN',
    'The AI planner returned tasks that do not fit this goal. Please try again.',
  )
}

export function validateGeneratedTasks(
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
    result.tasks.length > MAX_GENERATED_TASKS
  ) {
    throw invalidPlan()
  }

  const titles = createExistingTaskTitleSet(existingTasks)
  const tasks = result.tasks.map((task) => {
    if (
      !task ||
      typeof task !== 'object' ||
      Array.isArray(task) ||
      Object.keys(task).some((field) => !TASK_FIELDS.has(field)) ||
      Object.keys(task).length !== TASK_FIELDS.size
    ) {
      throw invalidPlan()
    }

    if (
      typeof task.description !== 'string' ||
      !task.description.trim() ||
      task.description.trim().length > 2000 ||
      typeof task.priority !== 'string' ||
      !TASK_PRIORITIES.has(task.priority)
    ) {
      throw invalidPlan()
    }

    const { title, dueDate } = validateGeneratedTaskTitleAndDate(task, {
      startDate,
      currentDate,
      targetDate,
      titles,
      invalidPlan: () => {
        throw invalidPlan()
      },
    })

    return {
      title,
      description: task.description.trim(),
      dueDate,
      priority: task.priority,
    }
  })

  const orderedTasks = tasks.sort((first, second) =>
    first.dueDate.localeCompare(second.dueDate),
  )
  return validateTaskPlanConstraints(orderedTasks, {
    taskCount,
    positionedTasks,
  })
}
