import { HttpError } from '../errors/HttpError.js'
import { parseDateOnly } from './resources.js'

const CHANGE_ACTIONS = new Set(['remove', 'update', 'reschedule', 'add'])
const TASK_PRIORITIES = new Set(['low', 'medium', 'high'])
const CHANGE_FIELDS = new Set([
  'action',
  'taskId',
  'title',
  'description',
  'dueDate',
  'priority',
  'reason',
])

function invalidProposal(message = 'The AI returned an invalid task-change proposal.') {
  throw new HttpError(502, 'INVALID_TASK_CHANGE_PROPOSAL', message)
}

function taskIdOf(task) {
  return String(task._id ?? task.id)
}

function normalizeExistingTask(task, taskNumber) {
  return {
    id: taskIdOf(task),
    taskNumber,
    title: task.title,
    description: task.description || '',
    dueDate: task.dueDate || null,
    status: task.status,
    priority: task.priority,
  }
}

function validateDate(value, goal, currentDate) {
  let dueDate
  try {
    dueDate = parseDateOnly(value, 'Task date')
  } catch {
    invalidProposal('Proposed task dates must be valid YYYY-MM-DD calendar dates.')
  }

  const earliestDate = goal.startDate && goal.startDate > currentDate
    ? goal.startDate
    : currentDate
  if (
    dueDate < earliestDate ||
    (goal.targetDate && dueDate > goal.targetDate)
  ) {
    invalidProposal('Proposed task dates must stay within the remaining goal period.')
  }
  return dueDate
}

function normalizeOperation(change, taskById, taskNumberById, goal, currentDate) {
  if (
    !change ||
    typeof change !== 'object' ||
    Array.isArray(change) ||
    Object.keys(change).some((field) => !CHANGE_FIELDS.has(field)) ||
    typeof change.action !== 'string' ||
    !CHANGE_ACTIONS.has(change.action) ||
    (change.reason !== undefined &&
      (typeof change.reason !== 'string' || change.reason.length > 500))
  ) {
    invalidProposal()
  }

  const operation = { action: change.action }
  if (change.reason !== undefined) {
    operation.reason = change.reason.trim()
  }

  if (change.action === 'add') {
    if (change.taskId !== undefined) {
      invalidProposal()
    }
    operation.title = normalizeTitle(change.title)
    operation.dueDate = validateDate(change.dueDate, goal, currentDate)
    operation.description = normalizeDescription(change.description)
    operation.priority = normalizePriority(change.priority)
    return operation
  }

  if (
    typeof change.taskId !== 'string' ||
    !taskById.has(change.taskId)
  ) {
    invalidProposal('A proposed change refers to a task outside this goal.')
  }
  const task = taskById.get(change.taskId)
  if (task.status === 'completed') {
    throw new HttpError(
      400,
      'COMPLETED_TASK_PROTECTED',
      'Completed tasks cannot be changed by an AI proposal.',
    )
  }
  operation.taskId = change.taskId
  operation.taskNumber = taskNumberById.get(change.taskId)

  if (change.action === 'remove') {
    if (Object.keys(change).some((field) => !['action', 'taskId', 'reason'].includes(field))) {
      invalidProposal()
    }
    return operation
  }

  if (change.action === 'reschedule') {
    if (
      Object.keys(change).some(
        (field) => !['action', 'taskId', 'dueDate', 'reason'].includes(field),
      )
    ) {
      invalidProposal()
    }
    operation.dueDate = validateDate(change.dueDate, goal, currentDate)
    if (operation.dueDate === task.dueDate) {
      invalidProposal('A reschedule must use a different date.')
    }
    return operation
  }

  if (Object.keys(change).some((field) => field === 'taskNumber')) {
    invalidProposal()
  }
  const changedFields = ['title', 'description', 'dueDate', 'priority'].filter(
    (field) => Object.hasOwn(change, field),
  )
  if (changedFields.length === 0) {
    invalidProposal('A task update must include at least one changed field.')
  }
  for (const field of changedFields) {
    if (field === 'title') {
      operation.title = normalizeTitle(change.title)
    } else if (field === 'description') {
      operation.description = normalizeDescription(change.description)
    } else if (field === 'dueDate') {
      operation.dueDate = validateDate(change.dueDate, goal, currentDate)
    } else if (field === 'priority') {
      operation.priority = normalizePriority(change.priority)
    }
  }
  if (
    changedFields.every((field) => {
      const currentValue =
        field === 'description' ? task.description || '' : task[field]
      return operation[field] === currentValue
    })
  ) {
    invalidProposal('A task update must change at least one value.')
  }
  return operation
}

function normalizeTitle(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 160) {
    invalidProposal('Proposed task names must be between 1 and 160 characters.')
  }
  return value.trim()
}

function normalizeDescription(value) {
  if (value === undefined) {
    return ''
  }
  if (typeof value !== 'string' || value.length > 2000) {
    invalidProposal('Proposed task descriptions must be no longer than 2000 characters.')
  }
  return value.trim()
}

function normalizePriority(value) {
  const priority = value ?? 'medium'
  if (typeof priority !== 'string' || !TASK_PRIORITIES.has(priority)) {
    invalidProposal('Proposed task priority is invalid.')
  }
  return priority
}

function buildPreview(operations, tasks) {
  const taskById = new Map(tasks.map((task) => [taskIdOf(task), task]))
  return operations.map((operation) => {
    const currentTask = operation.taskId ? taskById.get(operation.taskId) : null
    const before = currentTask
      ? normalizeExistingTask(currentTask, operation.taskNumber)
      : null
    if (operation.action === 'remove') {
      return {
        action: operation.action,
        taskId: operation.taskId,
        taskNumber: operation.taskNumber,
        reason: operation.reason || '',
        before,
        after: null,
      }
    }
    const after = currentTask
      ? {
          ...before,
          ...Object.fromEntries(
            ['title', 'description', 'dueDate', 'priority']
              .filter((field) => Object.hasOwn(operation, field))
              .map((field) => [field, operation[field]]),
          ),
        }
      : {
          title: operation.title,
          description: operation.description,
          dueDate: operation.dueDate,
          status: 'pending',
          priority: operation.priority,
        }
    return {
      action: operation.action,
      ...(operation.taskId ? { taskId: operation.taskId } : {}),
      ...(operation.taskNumber ? { taskNumber: operation.taskNumber } : {}),
      reason: operation.reason || '',
      before,
      after,
    }
  })
}

function ensureNoDuplicates(operations, tasks) {
  const operationById = new Map(
    operations
      .filter((operation) => operation.taskId)
      .map((operation) => [operation.taskId, operation]),
  )
  const originalCounts = new Map()
  const finalCounts = new Map()
  const increment = (counts, title) => {
    const normalized = title.trim().toLocaleLowerCase()
    counts.set(normalized, (counts.get(normalized) || 0) + 1)
  }
  for (const task of tasks) {
    increment(originalCounts, task.title)
    const taskId = taskIdOf(task)
    const operation = operationById.get(taskId)
    if (operation?.action === 'remove') {
      continue
    }
    increment(finalCounts, operation?.title ?? task.title)
  }
  for (const operation of operations) {
    if (operation.action === 'add') {
      increment(finalCounts, operation.title)
    }
  }
  for (const [title, count] of finalCounts) {
    if (count > 1 && count > (originalCounts.get(title) || 0)) {
      throw new HttpError(
        400,
        'DUPLICATE_PROPOSED_TASK',
        'The proposed changes would create duplicate tasks.',
      )
    }
  }
}

export function validateTaskChangeProposal(
  result,
  { tasks, goal, currentDate, requestedTaskNumbers = [] },
) {
  if (
    !result ||
    typeof result !== 'object' ||
    Array.isArray(result) ||
    Object.keys(result).length !== 1 ||
    !Array.isArray(result.changes) ||
    result.changes.length < 1 ||
    result.changes.length > 25
  ) {
    invalidProposal()
  }
  const taskById = new Map(tasks.map((task) => [taskIdOf(task), task]))
  const taskNumberById = new Map(
    tasks.map((task, index) => [taskIdOf(task), index + 1]),
  )
  const operations = result.changes.map((change) =>
    normalizeOperation(change, taskById, taskNumberById, goal, currentDate),
  )
  const changedTaskIds = operations
    .filter((operation) => operation.taskId)
    .map((operation) => operation.taskId)
  if (new Set(changedTaskIds).size !== changedTaskIds.length) {
    invalidProposal('A task can only appear once in a change proposal.')
  }

  for (const taskNumber of requestedTaskNumbers) {
    const referencedTaskId = taskIdOf(tasks[taskNumber - 1])
    if (!changedTaskIds.includes(referencedTaskId)) {
      invalidProposal(
        `The proposal did not include the change requested for task ${taskNumber}.`,
      )
    }
  }
  ensureNoDuplicates(operations, tasks)
  return {
    operations,
    changes: buildPreview(operations, tasks),
  }
}
