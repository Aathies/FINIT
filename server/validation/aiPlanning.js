import { HttpError } from '../errors/HttpError.js'
import { parseDateOnly } from './resources.js'

export const MAX_REQUESTED_TASKS = 25
export const PRODUCTIVITY_ONLY_MESSAGE =
  "I'm your FINIT productivity assistant. I can help create, organize, update and reschedule your tasks and goals. This question is outside my planning capabilities."

const PRODUCTIVITY_ACTION =
  /\b(add|build|change|complete|create|delete|develop|finish|generate|learn|make|modify|move|need|organize|plan|postpone|prioritize|recover|remove|reschedule|review|schedule|study|track|update|want|write|not needed|no longer needed)\b/i
const PRODUCTIVITY_CONTEXT =
  /\b(tasks?|goals?|schedules?|deadlines?|projects?|to-?dos?)\b/i
const UNRELATED_REQUEST =
  /\b(general knowledge|unrelated to (?:my )?(?:tasks?|goals?)|what(?:'s| is) the time|what(?:'s| is) my age)\b/i
const POSITIONAL_INSTRUCTION =
  /\b(?:task\s+-?\d+\s+(?:should|must|will|needs?\s+to|is)|(?:last|final)\s+task\s+(?:should|must|will|is))\b/i
const POSITION_ASSIGNMENT_PREFIX =
  /\btask\s+(-?\d+)\s+(?:should|must|will|needs?\s+to|is(?!\s+(?:not|no|unneeded)))\b/gi
const POSITION_ASSIGNMENT =
  /\btask\s+(-?\d+)\s+(?:should\s+be\s+named|should\s+be\s+called|should\s+be|must\s+be\s+named|must\s+be\s+called|must\s+be|should(?!\s+be)|must(?!\s+be)|will\s+be|needs?\s+to\s+be|called|named|is(?!\s+(?:not|no|unneeded))|[:=])\s*["'“]?([^.!?,;\n]+?)(?=\s+and\s+(?:(?:the\s+)?task\s+-?\d+|(?:the\s+)?(?:last|final)\s+task)\b|[.!?,;\n]|$)/gi
const LAST_TASK_ASSIGNMENT =
  /\b(?:the\s+)?(?:last|final)\s+task\s+(?:should\s+be\s+named|should\s+be\s+called|should\s+be|must\s+be\s+named|must\s+be\s+called|must\s+be|should(?!\s+be)|must(?!\s+be)|will\s+be|is)\s*["'“]?([^.!?,;\n]+?)(?=\s+and\s+(?:the\s+)?task\s+-?\d+\b|[.!?,;\n]|$)/gi

function invalidRequest(code, message) {
  throw new HttpError(400, code, message)
}

function parseTaskCount(value) {
  if (value === undefined || value === null || value === '') {
    return undefined
  }

  const taskCount =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (
    !Number.isInteger(taskCount) ||
    taskCount < 1 ||
    taskCount > MAX_REQUESTED_TASKS
  ) {
    invalidRequest(
      'INVALID_TASK_COUNT',
      `Task count must be an integer between 1 and ${MAX_REQUESTED_TASKS}.`,
    )
  }
  return taskCount
}

function parseInstructions(value) {
  if (value === undefined) {
    return ''
  }
  if (typeof value !== 'string' || value.trim().length > 2000) {
    invalidRequest(
      'INVALID_AI_INSTRUCTIONS',
      'Instructions must be text no longer than 2000 characters.',
    )
  }
  return value.trim()
}

function normalizeAssignedTitle(value) {
  return value.trim().replace(/^["'“]|["'”]$/g, '').trim()
}

function mentionedTaskCounts(instructions) {
  const counts = new Set()
  const expression =
    /\b(?:(?:exactly\s+)?(?:want|need|create|generate|make|plan)\s+|exactly\s+)?(\d+)\s+tasks?\b/gi
  for (const match of instructions.matchAll(expression)) {
    counts.add(Number(match[1]))
  }
  return [...counts]
}

function parseRequestedPositions(instructions) {
  const positions = new Map()
  for (const match of instructions.matchAll(POSITION_ASSIGNMENT)) {
    const position = Number(match[1])
    const title = normalizeAssignedTitle(match[2])
    if (title) {
      positions.set(position, [...(positions.get(position) || []), title])
    }
  }
  return positions
}

export function assertProductivityIntent(instructions) {
  if (!instructions) {
    return
  }

  if (
    UNRELATED_REQUEST.test(instructions) ||
    (!PRODUCTIVITY_ACTION.test(instructions) &&
      !POSITIONAL_INSTRUCTION.test(instructions)) ||
    !PRODUCTIVITY_CONTEXT.test(instructions)
  ) {
    throw new HttpError(
      400,
      'UNSUPPORTED_AI_INTENT',
      PRODUCTIVITY_ONLY_MESSAGE,
    )
  }
}

export function parseTaskPlanRequest({ taskCount, instructions } = {}) {
  const normalizedInstructions = parseInstructions(instructions)
  const requestedCount = parseTaskCount(taskCount)
  const countsInText = mentionedTaskCounts(normalizedInstructions)
  if (countsInText.length > 1) {
    invalidRequest(
      'CONTRADICTORY_TASK_COUNT',
      'The instructions specify more than one task count. Please choose a single count.',
    )
  }
  const textTaskCount =
    countsInText.length === 1 ? parseTaskCount(countsInText[0]) : undefined
  if (
    requestedCount !== undefined &&
    textTaskCount !== undefined &&
    textTaskCount !== requestedCount
  ) {
    invalidRequest(
      'CONTRADICTORY_TASK_COUNT',
      'The task count field conflicts with the count in your instructions.',
    )
  }

  let exactTaskCount = requestedCount ?? textTaskCount
  const requestedPositions = parseRequestedPositions(normalizedInstructions)
  for (const match of normalizedInstructions.matchAll(POSITION_ASSIGNMENT_PREFIX)) {
    if (!requestedPositions.has(Number(match[1]))) {
      invalidRequest(
        'INVALID_TASK_POSITION',
        `Provide a task name for requested position ${match[1]}.`,
      )
    }
  }
  const lastTaskMatches = [...normalizedInstructions.matchAll(LAST_TASK_ASSIGNMENT)]
  if (lastTaskMatches.length > 0 && exactTaskCount === undefined) {
    invalidRequest(
      'TASK_COUNT_REQUIRED',
      'Specify the exact number of tasks to identify the last task position.',
    )
  }

  const positionedTasks = []
  for (const [position, titles] of requestedPositions) {
    if (!Number.isInteger(position) || position < 1) {
      invalidRequest(
        'INVALID_TASK_POSITION',
        'Task positions must use positive, 1-based numbering.',
      )
    }
    if (new Set(titles).size > 1) {
      invalidRequest(
        'CONTRADICTORY_TASK_POSITION',
        `Task ${position} is assigned more than one different name.`,
      )
    }
    if (titles[0].trim().length > 160) {
      invalidRequest(
        'INVALID_TASK_POSITION',
        `The requested title for task ${position} must be 160 characters or fewer.`,
      )
    }
    positionedTasks.push({ position, title: titles[0] })
  }

  if (lastTaskMatches.length > 1) {
    const lastTitles = new Set(
      lastTaskMatches.map((match) => normalizeAssignedTitle(match[1])),
    )
    if (lastTitles.size > 1) {
      invalidRequest(
        'CONTRADICTORY_TASK_POSITION',
        'The last task is assigned more than one different name.',
      )
    }
  }
  if (lastTaskMatches.length > 0) {
    const position = exactTaskCount
    const title = normalizeAssignedTitle(lastTaskMatches[0][1])
    const existing = positionedTasks.find((task) => task.position === position)
    if (existing && existing.title !== title) {
      invalidRequest(
        'CONTRADICTORY_TASK_POSITION',
        `Task ${position} is assigned more than one different name.`,
      )
    }
    if (!existing) {
      positionedTasks.push({ position, title })
    }
  }

  if (exactTaskCount !== undefined) {
    parseTaskCount(exactTaskCount)
  } else if (
    positionedTasks.some(({ position }) => position > MAX_REQUESTED_TASKS)
  ) {
    invalidRequest(
      'INVALID_TASK_POSITION',
      `Task positions cannot exceed ${MAX_REQUESTED_TASKS}.`,
    )
  }
  if (exactTaskCount !== undefined) {
    for (const { position } of positionedTasks) {
      if (position > exactTaskCount) {
        invalidRequest(
          'INVALID_TASK_POSITION',
          `Task ${position} is outside the requested plan of ${exactTaskCount} tasks.`,
        )
      }
    }
    const normalizedPositionTitles = positionedTasks.map(({ title }) =>
      title.toLocaleLowerCase(),
    )
    if (new Set(normalizedPositionTitles).size !== normalizedPositionTitles.length) {
      invalidRequest(
        'CONTRADICTORY_TASK_POSITION',
        'A task title cannot be assigned to more than one position.',
      )
    }
  }

  assertProductivityIntent(normalizedInstructions)
  return {
    taskCount: exactTaskCount,
    instructions: normalizedInstructions,
    positionedTasks: positionedTasks.sort(
      (first, second) => first.position - second.position,
    ),
  }
}

export function validateRequestedTaskPositions(positionedTasks, existingTasks) {
  const existingTitles = new Set(
    existingTasks.map((task) => task.title.trim().toLocaleLowerCase()),
  )
  for (const { position, title } of positionedTasks) {
    if (existingTitles.has(title.toLocaleLowerCase())) {
      invalidRequest(
        'CONTRADICTORY_TASK_POSITION',
        `The requested title for task ${position} already exists in this goal. Choose a different title.`,
      )
    }
  }
}

export function validateTaskPlanConstraints(
  tasks,
  { taskCount, positionedTasks = [] } = {},
) {
  if (taskCount !== undefined && tasks.length !== taskCount) {
    throw new HttpError(
      502,
      'AI_TASK_COUNT_MISMATCH',
      `The AI planner returned ${tasks.length} tasks, but exactly ${taskCount} were requested.`,
    )
  }

  for (const { position, title } of positionedTasks) {
    if (tasks[position - 1]?.title !== title) {
      throw new HttpError(
        502,
        'AI_TASK_POSITION_MISMATCH',
        `The AI planner did not place "${title}" at task ${position}.`,
      )
    }
  }
  return tasks
}

export function createExistingTaskTitleSet(existingTasks = []) {
  return new Set(
    existingTasks.map((task) => task.title.trim().toLocaleLowerCase()),
  )
}

export function validateGeneratedTaskTitleAndDate(
  task,
  { startDate, currentDate, targetDate, titles, invalidPlan },
) {
  if (
    typeof task.title !== 'string' ||
    !task.title.trim() ||
    task.title.trim().length > 160 ||
    typeof task.date !== 'string'
  ) {
    invalidPlan()
  }

  let dueDate
  try {
    dueDate = parseDateOnly(task.date, 'Task date')
  } catch {
    invalidPlan()
  }

  const title = task.title.trim()
  const normalizedTitle = title.toLocaleLowerCase()
  if (
    dueDate < startDate ||
    dueDate < currentDate ||
    dueDate > targetDate ||
    titles.has(normalizedTitle)
  ) {
    invalidPlan()
  }
  titles.add(normalizedTitle)
  return { title, dueDate }
}

export function validateTaskPlanReplay(
  tasks,
  { taskCount, positionedTasks = [] } = {},
) {
  if (
    (taskCount !== undefined && tasks.length !== taskCount) ||
    positionedTasks.some(
      ({ position, title }) => tasks[position - 1]?.title !== title,
    )
  ) {
    throw new HttpError(
      409,
      'IDEMPOTENCY_KEY_REUSED',
      'This request key was already used for a different task plan. Start a new plan request.',
    )
  }
}

export function validateTaskNumberReferences(instructions, tasks) {
  const references = new Set()
  const expression = /\btasks?\s+#?\s*(-?\d+)\b/gi
  const taskCount = tasks.length
  for (const match of instructions.matchAll(expression)) {
    const taskNumber = Number(match[1])
    if (!Number.isInteger(taskNumber) || taskNumber < 1 || taskNumber > taskCount) {
      const guidance =
        taskCount === 0
          ? 'Please ask to add a task.'
          : `Please choose a task number between 1 and ${taskCount} or ask to add a task.`
      throw new HttpError(
        400,
        'INVALID_TASK_NUMBER',
        `You currently have ${taskCount} tasks, so task ${taskNumber} does not exist. ${guidance}`,
      )
    }
    references.add(taskNumber)
  }
  return [...references]
}
