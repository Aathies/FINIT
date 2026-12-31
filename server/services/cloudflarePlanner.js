import { HttpError } from '../errors/HttpError.js'
import { parseDateOnly } from '../validation/resources.js'

export const CLOUDFLARE_DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const MAX_FAST_GENERATED_TASKS = 25
const REQUEST_TIMEOUT_MS = 20_000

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

function invalidModelResponse() {
  return new HttpError(
    502,
    'CLOUDFLARE_INVALID_RESPONSE',
    'Fast AI Generator returned an invalid plan. Please try again.',
  )
}

function validateFunctionArguments(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !Array.isArray(value.tasks) ||
    value.tasks.length < 1 ||
    value.tasks.length > MAX_FAST_GENERATED_TASKS
  ) {
    throw invalidModelResponse()
  }

  for (const task of value.tasks) {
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
      throw invalidModelResponse()
    }

    try {
      parseDateOnly(task.date, 'Task date')
    } catch {
      throw invalidModelResponse()
    }
  }

  return value
}

function providerError(status) {
  if (status === 408) {
    return new HttpError(
      504,
      'CLOUDFLARE_TIMEOUT',
      'Fast AI Generator took too long to respond. Please try again.',
    )
  }
  if (status === 429) {
    return new HttpError(
      429,
      'CLOUDFLARE_RATE_LIMITED',
      'Fast AI Generator is temporarily rate-limited. Please try again later.',
    )
  }
  if (status === 401 || status === 403) {
    return new HttpError(
      503,
      'CLOUDFLARE_CONFIGURATION_ERROR',
      'Fast AI Generator is not configured correctly. Contact support.',
    )
  }
  return new HttpError(
    502,
    'CLOUDFLARE_UNAVAILABLE',
    'Fast AI Generator is temporarily unavailable. Please try again.',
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
  }) {
    const accountId = accountIdProvider()?.trim()
    const apiToken = apiTokenProvider()?.trim()
    const model = modelProvider()?.trim()
    if (!accountId || !apiToken || !model) {
      throw new HttpError(
        503,
        'CLOUDFLARE_NOT_CONFIGURED',
        'Fast AI Generator is unavailable because Cloudflare AI is not configured.',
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
            'Create a concise, practical chronological task plan. Call create_tasks exactly once. Use specific task titles and real calendar dates only within the planning start and goal target dates. Do not duplicate existing work.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            goal,
            currentDate,
            planningStartDate,
            timezone,
            existingTasks,
          }),
        },
      ],
      tools: [CREATE_TASKS_TOOL],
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
          'Fast AI Generator took too long to respond. Please try again.',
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
      toolCalls.length !== 1 ||
      toolCalls[0]?.type !== 'function' ||
      toolCalls[0]?.function?.name !== 'create_tasks' ||
      typeof toolCalls[0]?.function?.arguments !== 'string'
    ) {
      throw invalidModelResponse()
    }

    let args
    try {
      args = JSON.parse(toolCalls[0].function.arguments)
    } catch {
      throw invalidModelResponse()
    }
    return validateFunctionArguments(args)
  }
}

export const generateFastGoalPlan = createCloudflarePlanner()
