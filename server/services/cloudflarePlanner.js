import { HttpError } from '../errors/HttpError.js'
import { parseDateOnly } from '../validation/resources.js'
import { MAX_REQUESTED_TASKS } from '../validation/aiPlanning.js'

export const CLOUDFLARE_DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const MAX_FAST_GENERATED_TASKS = MAX_REQUESTED_TASKS
const REQUEST_TIMEOUT_MS = 60_000

const CREATE_TASKS_TOOL = {
  type: 'function',
  function: {
    name: 'create_tasks',
    description: 'Creates a dated task plan for the user’s goal.',
    parameters: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_FAST_GENERATED_TASKS,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              date: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
            },
            required: ['title', 'date'],
            additionalProperties: false,
          },
        },
      },
      required: ['tasks'],
      additionalProperties: false,
    },
  },
}

function createTasksTool(taskCount) {
  if (taskCount === undefined) {
    return CREATE_TASKS_TOOL
  }
  return {
    ...CREATE_TASKS_TOOL,
    function: {
      ...CREATE_TASKS_TOOL.function,
      parameters: {
        ...CREATE_TASKS_TOOL.function.parameters,
        properties: {
          ...CREATE_TASKS_TOOL.function.parameters.properties,
          tasks: {
            ...CREATE_TASKS_TOOL.function.parameters.properties.tasks,
            minItems: taskCount,
            maxItems: taskCount,
          },
        },
      },
    },
  }
}

function invalidModelResponse() {
  return new HttpError(
    502,
    'CLOUDFLARE_INVALID_RESPONSE',
    'AI plan generation returned an invalid plan. Please try again.',
  )
}

function isObjectRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseJsonValue(value) {
  let parsed = value
  for (let depth = 0; typeof parsed === 'string' && depth < 2; depth += 1) {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      throw invalidModelResponse()
    }
  }
  return parsed
}

function normalizeFunctionArguments(value, { taskCount } = {}) {
  const args = parseJsonValue(value)
  if (
    !isObjectRecord(args) ||
    Object.keys(args).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(args, 'tasks')
  ) {
    throw invalidModelResponse()
  }

  const tasks = parseJsonValue(args.tasks)
  if (
    !Array.isArray(tasks) ||
    (tasks.length < 1 && taskCount === undefined)
  ) {
    throw invalidModelResponse()
  }
  if (tasks.length > MAX_FAST_GENERATED_TASKS) {
    if (taskCount !== undefined) {
      throw new HttpError(
        502,
        'AI_TASK_COUNT_MISMATCH',
        `The AI planner returned ${tasks.length} tasks, but exactly ${taskCount} were requested.`,
      )
    }
    throw invalidModelResponse()
  }

  return tasks.map((task) => {
    if (
      !isObjectRecord(task) ||
      Object.keys(task).some(
        (field) => !['title', 'date', 'dueDate'].includes(field),
      ) ||
      typeof task.title !== 'string' ||
      !task.title.trim() ||
      task.title.trim().length > 160 ||
      ('date' in task && 'dueDate' in task && task.date !== task.dueDate)
    ) {
      throw invalidModelResponse()
    }

    const date = 'date' in task ? task.date : task.dueDate
    if (typeof date !== 'string') {
      throw invalidModelResponse()
    }

    try {
      parseDateOnly(date, 'Task date')
    } catch {
      throw invalidModelResponse()
    }

    return { title: task.title, date }
  })
}

function providerError(status) {
  if (status === 408) {
    return new HttpError(
      504,
      'CLOUDFLARE_TIMEOUT',
      'AI plan generation took too long to respond. Please try again.',
    )
  }
  if (status === 429) {
    return new HttpError(
      429,
      'CLOUDFLARE_RATE_LIMITED',
      'AI plan generation is temporarily rate-limited. Please try again later.',
    )
  }
  if (status === 401 || status === 403) {
    return new HttpError(
      503,
      'CLOUDFLARE_CONFIGURATION_ERROR',
      'AI plan generation is not configured correctly. Contact support.',
    )
  }
  return new HttpError(
    502,
    'CLOUDFLARE_UNAVAILABLE',
    'AI plan generation is temporarily unavailable. Please try again.',
  )
}

export function createCloudflarePlanner({
  accountIdProvider = () => process.env.CLOUDFLARE_ACCOUNT_ID,
  apiTokenProvider = () => process.env.CLOUDFLARE_API_TOKEN,
  modelProvider = () =>
    process.env.CLOUDFLARE_AI_MODEL || CLOUDFLARE_DEFAULT_MODEL,
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  return async function generateFastGoalPlan({
    goal,
    currentDate,
    planningStartDate = currentDate,
    timezone = 'UTC',
    existingTasks,
    taskCount,
    positionedTasks,
    instructions,
    correction,
  }) {
    const accountId = accountIdProvider()?.trim()
    const apiToken = apiTokenProvider()?.trim()
    const model = modelProvider()?.trim()
    if (!accountId || !apiToken || !model) {
      throw new HttpError(
        503,
        'CLOUDFLARE_NOT_CONFIGURED',
        'AI plan generation is unavailable because Cloudflare AI is not configured.',
      )
    }

    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      accountId,
    )}/ai/v1/chat/completions`
    const body = {
      model,
      messages: [
        {
          role: 'system',
          content:
            `Create a concise, practical chronological task plan. Call create_tasks exactly once. Use specific task titles and real calendar dates only within the planning start and goal target dates. Do not duplicate existing work. ${
              taskCount === undefined
                ? ''
                : `Return exactly ${taskCount} tasks, with no more or fewer.`
            } ${
              positionedTasks?.length
                ? `Place these exact titles at these 1-based positions in chronological order: ${JSON.stringify(positionedTasks)}.`
                : ''
            } Follow the user's additional instructions for unspecified positions. ${
              correction
                ? `The previous attempt failed validation: ${correction} Correct that failure.`
                : ''
            }`,
        },
        {
          role: 'user',
          content: JSON.stringify({
            goal,
            currentDate,
            planningStartDate,
            timezone,
            existingTasks,
            ...(taskCount === undefined ? {} : { taskCount }),
            ...(positionedTasks?.length ? { positionedTasks } : {}),
            ...(instructions ? { instructions } : {}),
          }),
        },
      ],
      tools: [createTasksTool(taskCount)],
      tool_choice: 'required',
    }

    let response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new HttpError(
          504,
          'CLOUDFLARE_TIMEOUT',
          'AI plan generation took too long to respond. Please try again.',
        )
      }
      throw providerError()
    }

    if (!response.ok) {
      throw providerError(response.status)
    }

    let payload
    try {
      payload = await response.json()
    } catch {
      throw invalidModelResponse()
    }

    const toolCalls = payload?.choices?.[0]?.message?.tool_calls
    if (
      !Array.isArray(toolCalls) ||
      toolCalls.length < 1 ||
      toolCalls.length > MAX_FAST_GENERATED_TASKS
    ) {
      throw invalidModelResponse()
    }

    const tasks = []
    for (const toolCall of toolCalls) {
      if (
        toolCall?.type !== 'function' ||
        toolCall?.function?.name !== 'create_tasks'
      ) {
        throw invalidModelResponse()
      }
      tasks.push(
        ...normalizeFunctionArguments(toolCall.function.arguments, {
          taskCount,
        }),
      )
      if (tasks.length > MAX_FAST_GENERATED_TASKS) {
        if (taskCount !== undefined) {
          throw new HttpError(
            502,
            'AI_TASK_COUNT_MISMATCH',
            `The AI planner returned more than ${MAX_FAST_GENERATED_TASKS} tasks, but exactly ${taskCount} were requested.`,
          )
        }
        throw invalidModelResponse()
      }
    }

    return { tasks }
  }
}

export const generateFastGoalPlan = createCloudflarePlanner()
