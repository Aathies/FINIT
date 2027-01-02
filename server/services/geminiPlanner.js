import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { HttpError } from '../errors/HttpError.js'
import { MAX_REQUESTED_TASKS } from '../validation/aiPlanning.js'

export const GEMINI_MODEL = 'gemini-helium'
export const MAX_GENERATED_TASKS = MAX_REQUESTED_TASKS
export const MAX_OUTPUT_TOKENS = 4096
const MAX_ATTEMPTS = 2
const RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 1500
const MAX_PROVIDER_MESSAGE_LENGTH = 300

const CREATE_TASKS_TOOL = {
  name: 'create_tasks',
  description: 'Creates a chronological task plan for the user’s goal.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      tasks: {
        type: 'array',
        minItems: 1,
        maxItems: MAX_GENERATED_TASKS,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'A specific, actionable task title.' },
            description: { type: 'string', description: 'Useful instructions for completing the task.' },
            date: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
          },
          required: ['title', 'description', 'date', 'priority'],
          additionalProperties: false,
        },
      },
    },
    required: ['tasks'],
    additionalProperties: false,
  },
}

function invalidFunctionResponse() {
  return new HttpError(
    502,
    'INVALID_AI_RESPONSE',
    'The AI planner returned an invalid plan. Please try again.',
  )
}

function getHttpStatus(error) {
  const status = Number(error?.status || error?.statusCode)
  return Number.isInteger(status) && status > 0 ? status : undefined
}

function isLocalTimeout(error) {
  const timeoutNames = new Set([
    'TimeoutError',
    'ContinuationTimeoutError',
    'APIConnectionTimeoutError',
    'AbortError',
    'APIUserAbortError',
  ])
  const timeoutCodes = new Set([
    'ETIMEDOUT',
    'ECONNABORTED',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT',
    'UND_ERR_BODY_TIMEOUT',
  ])
  return getErrorChain(error).some(
    (item) => timeoutNames.has(item?.name) || timeoutCodes.has(item?.code),
  )
}

function getErrorChain(error) {
  const chain = []
  const seen = new Set()
  let current = error
  while (current && !seen.has(current) && chain.length < 5) {
    chain.push(current)
    seen.add(current)
    current = current.cause
  }
  return chain
}

function getErrorClassification(error) {
  if (isLocalTimeout(error)) {
    return 'local_timeout'
  }

  const status = getHttpStatus(error)
  if (status === 408) {
    return 'provider_timeout'
  }
  if (status === 429) {
    return 'rate_limited'
  }
  if (status >= 500 && status <= 599) {
    return 'provider_server_error'
  }
  if (status >= 400 && status <= 499) {
    return 'provider_client_error'
  }
  const connectionNames = new Set(['APIConnectionError', 'ConnectionError'])
  const connectionCodes = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ENOTFOUND',
    'EAI_AGAIN',
    'UND_ERR_SOCKET',
  ])
  if (
    getErrorChain(error).some(
      (item) => connectionNames.has(item?.name) || connectionCodes.has(item?.code),
    )
  ) {
    return 'connection_error'
  }
  return 'unknown'
}

function isRetryableHttpError(error) {
  const status = getHttpStatus(error)
  return status === 408 || (status >= 500 && status <= 599)
}

function getRetryDelayMs(error, fallbackDelayMs, observedRetryAfterMs) {
  if (Number.isFinite(observedRetryAfterMs) && observedRetryAfterMs >= 0) {
    return Math.min(observedRetryAfterMs, MAX_RETRY_DELAY_MS)
  }

  const retryAfterMs = Number(error?.headers?.get?.('retry-after-ms'))
  if (Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    return Math.min(retryAfterMs, MAX_RETRY_DELAY_MS)
  }

  const retryAfter = error?.headers?.get?.('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS)
    }

    const date = Date.parse(retryAfter)
    if (Number.isFinite(date)) {
      return Math.min(Math.max(0, date - Date.now()), MAX_RETRY_DELAY_MS)
    }
  }

  return Math.min(Math.max(0, fallbackDelayMs), MAX_RETRY_DELAY_MS)
}

function isObjectRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function providerErrorRecords(error) {
  let payload = error?.error
  if (!isObjectRecord(payload) && typeof error?.message === 'string') {
    try {
      payload = JSON.parse(error.message)
    } catch {
      return []
    }
  }
  if (!isObjectRecord(payload)) {
    return []
  }

  const records = []
  if (isObjectRecord(payload.error)) {
    records.push(payload.error)
  }
  records.push(payload)
  return records
}

function providerErrorField(records, field) {
  for (const record of records) {
    if (typeof record[field] === 'string' || typeof record[field] === 'number') {
      return record[field]
    }
  }
  return undefined
}

function providerErrorReason(records) {
  const directReason = providerErrorField(records, 'reason')
  if (directReason !== undefined) {
    return directReason
  }

  for (const record of records) {
    if (!Array.isArray(record.details)) {
      continue
    }
    const detail = record.details.find(
      (item) => isObjectRecord(item) && typeof item.reason === 'string',
    )
    if (detail) {
      return detail.reason
    }
  }
  return undefined
}

function redactSensitiveText(value, sensitiveValues) {
  let safeText = value
  for (const sensitiveValue of sensitiveValues) {
    if (typeof sensitiveValue === 'string' && sensitiveValue.length > 0) {
      safeText = safeText.replaceAll(sensitiveValue, '[redacted]')
    }
  }

  return safeText
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]')
    .replace(
      /(x-goog-api-key|api[_-]?key|authorization)(\s*[:=]\s*)[^\s,;]+/gi,
      '$1$2[redacted]',
    )
    .replace(/[\r\n\t]+/g, ' ')
}

function safeDiagnosticValue(value, maxLength = 80, sensitiveValues = []) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined
  }
  const safeValue = redactSensitiveText(String(value), sensitiveValues)
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, maxLength)
  return safeValue || undefined
}

function logProviderError(
  error,
  { requestId, attempts, attemptDurationMs, durationMs, sensitiveValues },
  logError,
) {
  const records = providerErrorRecords(error)
  const rawMessage =
    providerErrorField(records, 'message') ??
    (records.length === 0 && typeof error?.message === 'string' ? error.message : undefined)
  const providerMessage =
    typeof rawMessage === 'string' && rawMessage.trim()
      ? redactSensitiveText(rawMessage, sensitiveValues)
          .slice(0, MAX_PROVIDER_MESSAGE_LENGTH)
          .trim()
      : undefined
  const errorName =
    safeDiagnosticValue(error?.name, 80, sensitiveValues) ||
    safeDiagnosticValue(error?.constructor?.name, 80, sensitiveValues) ||
    'Error'
  const providerCode =
    safeDiagnosticValue(providerErrorField(records, 'code'), 80, sensitiveValues) ||
    safeDiagnosticValue(error?.code, 80, sensitiveValues)
  const providerStatus = safeDiagnosticValue(
    providerErrorField(records, 'status'),
    80,
    sensitiveValues,
  )
  const providerReason = safeDiagnosticValue(
    providerErrorReason(records),
    80,
    sensitiveValues,
  )
  const status = getHttpStatus(error)

  logError('Gemini planner request failed', {
    requestId,
    errorName,
    errorClassification: getErrorClassification(error),
    httpStatus: status,
    providerCode,
    providerStatus,
    providerReason,
    providerMessage,
    localTimeout: isLocalTimeout(error),
    attemptNumber: attempts,
    attempts,
    attemptDurationMs,
    totalDurationMs: durationMs,
    durationMs,
  })
}

function providerError(error) {
  const status = getHttpStatus(error)
  if (isLocalTimeout(error) || status === 408) {
    return new HttpError(
      504,
      'GEMINI_TIMEOUT',
      'The AI planner took too long to respond. Please try again.',
    )
  }
  if (status === 429) {
    return new HttpError(
      429,
      'GEMINI_RATE_LIMITED',
      'The AI planner is temporarily rate-limited. Please try again later.',
    )
  }
  if (status === 401 || status === 403) {
    return new HttpError(
      503,
      'GEMINI_CONFIGURATION_ERROR',
      'The AI planner is not configured correctly. Contact support.',
    )
  }
  if (status === 400) {
    return new HttpError(
      502,
      'GEMINI_INVALID_REQUEST',
      'The AI planner is temporarily unavailable. Please try again.',
    )
  }
  if (getErrorClassification(error) === 'connection_error') {
    return new HttpError(
      502,
      'GEMINI_CONNECTION_ERROR',
      'The AI planner is temporarily unavailable. Please try again.',
    )
  }
  return new HttpError(
    502,
    'GEMINI_UNAVAILABLE',
    'The AI planner is temporarily unavailable. Please try again.',
  )
}

function getTaskCountHint(planningStartDate, targetDate) {
  const start = Date.parse(`${planningStartDate}T00:00:00.000Z`)
  const target = Date.parse(`${targetDate}T00:00:00.000Z`)
  const days = Math.floor((target - start) / 86_400_000) + 1
  return Math.min(MAX_GENERATED_TASKS, Math.max(1, Math.ceil((days * 2) / 7)))
}

function createTasksTool(taskCount) {
  if (taskCount === undefined) {
    return CREATE_TASKS_TOOL
  }
  return {
    ...CREATE_TASKS_TOOL,
    parametersJsonSchema: {
      ...CREATE_TASKS_TOOL.parametersJsonSchema,
      properties: {
        ...CREATE_TASKS_TOOL.parametersJsonSchema.properties,
        tasks: {
          ...CREATE_TASKS_TOOL.parametersJsonSchema.properties.tasks,
          minItems: taskCount,
          maxItems: taskCount,
        },
      },
    },
  }
}

export function createGeminiPlanner({
  apiKeyProvider = () => process.env.GEMINI_API_KEY,
  clientFactory = createGeminiClient,
  model = GEMINI_MODEL,
  retryDelayMs = RETRY_DELAY_MS,
  sleep = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
  logError = (...args) => console.error(...args),
} = {}) {
  return async function generateGoalPlan({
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
    const apiKey = apiKeyProvider()?.trim()
    if (!apiKey) {
      throw new HttpError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'AI planning is unavailable because the Gemini API key is not configured.',
      )
    }

    const taskCountHint = getTaskCountHint(
      planningStartDate,
      goal.targetDate,
    )
    let attempts = 0
    let attemptDurationMs = 0
    const requestId = randomUUID()
    let sensitiveValues = [apiKey]
    const geminiStartedAt = performance.now()
    try {
      let observedRetryAfterMs
      const client = clientFactory(apiKey, {
        onResponse(response) {
          observedRetryAfterMs = parseRetryAfterMs(response?.headers)
        },
      })
      const contents = JSON.stringify({
        goal,
        currentDate,
        planningStartDate,
        timezone,
        taskCountHint,
        existingTasks,
        ...(taskCount === undefined ? {} : { taskCount }),
        ...(positionedTasks?.length ? { positionedTasks } : {}),
        ...(instructions ? { instructions } : {}),
      })
      const countInstruction =
        taskCount === undefined
          ? `Aim for about ${taskCountHint} tasks when useful, fewer for simpler goals, and do not add filler.`
          : `Return exactly ${taskCount} tasks, with no more or fewer.`
      const positionInstruction = positionedTasks?.length
        ? `Place these exact titles at these 1-based positions in the chronologically ordered task list: ${JSON.stringify(positionedTasks)}.`
        : ''
      const correctionInstruction = correction
        ? `The previous attempt failed validation: ${correction} Correct that failure in this attempt.`
        : ''
      const systemInstruction = `Create a concise, practical, chronological task plan. Use specific actionable steps, concise descriptions, appropriate priorities, and the full goal date range without duplicating existing work. Never schedule before the planning start date or after the target date. ${countInstruction} ${positionInstruction} Follow the user's additional instructions for unspecified task positions. ${correctionInstruction} Call create_tasks exactly once.`
      sensitiveValues = [
        apiKey,
        contents,
        goal.title,
        goal.description,
        timezone,
        instructions,
        correction,
        ...(Array.isArray(positionedTasks)
          ? positionedTasks.flatMap((task) => Object.values(task))
          : []),
        ...(Array.isArray(existingTasks)
          ? existingTasks.flatMap((task) => Object.values(task))
          : []),
      ]

      while (attempts < MAX_ATTEMPTS) {
        attempts += 1
        const attemptStartedAt = performance.now()
        observedRetryAfterMs = undefined
        try {
          const response = await client.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              automaticContinuation: false,
              maxOutputTokens: MAX_OUTPUT_TOKENS,
              thinkingConfig: { thinkingLevel: 'minimal' },
              tools: [{ functionDeclarations: [createTasksTool(taskCount)] }],
              toolConfig: {
                functionCallingConfig: {
                  mode: FunctionCallingConfigMode.ANY,
                  allowedFunctionNames: ['create_tasks'],
                },
              },
              httpOptions: {
                retryOptions: { attempts: 1 },
              },
            },
          })
          const candidates = response?.candidates
          if (!Array.isArray(candidates) || candidates.length !== 1) {
            throw invalidFunctionResponse()
          }
          const parts = candidates[0]?.content?.parts
          const calls = Array.isArray(parts)
            ? parts
                .filter(
                  (part) =>
                    part &&
                    Object.prototype.hasOwnProperty.call(part, 'functionCall'),
                )
                .map((part) => part.functionCall)
            : []
          if (
            calls.length !== 1 ||
            !isObjectRecord(calls[0]) ||
            calls[0].name !== 'create_tasks' ||
            !isObjectRecord(calls[0].args)
          ) {
            throw invalidFunctionResponse()
          }
          return calls[0].args
        } catch (error) {
          if (error instanceof HttpError) {
            throw error
          }
          attemptDurationMs = Math.round(performance.now() - attemptStartedAt)
          if (attempts >= MAX_ATTEMPTS || !isRetryableHttpError(error)) {
            throw error
          }

          const delayMs = getRetryDelayMs(error, retryDelayMs, observedRetryAfterMs)
          if (delayMs > 0) {
            await sleep(delayMs)
          }
        }
      }
    } catch (error) {
      if (error instanceof HttpError) {
        throw error
      }
      logProviderError(
        error,
        {
          requestId,
          attempts,
          attemptDurationMs,
          durationMs: Math.round(performance.now() - geminiStartedAt),
          sensitiveValues,
        },
        logError,
      )
      throw providerError(error)
    }
  }
}

export const generateGoalPlan = createGeminiPlanner()

function parseRetryAfterMs(headers) {
  const retryAfterMs = Number(headers?.get?.('retry-after-ms'))
  if (Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
    return Math.min(retryAfterMs, MAX_RETRY_DELAY_MS)
  }

  const retryAfter = headers?.get?.('retry-after')
  if (!retryAfter) {
    return undefined
  }
  const seconds = Number(retryAfter)
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS)
  }

  const date = Date.parse(retryAfter)
  return Number.isFinite(date)
    ? Math.min(Math.max(0, date - Date.now()), MAX_RETRY_DELAY_MS)
    : undefined
}

export function createGeminiClient(apiKey, { onResponse } = {}) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      fetch: async (...args) => {
        const response = await globalThis.fetch(...args)
        onResponse?.(response)
        return response
      },
    },
  })
}
