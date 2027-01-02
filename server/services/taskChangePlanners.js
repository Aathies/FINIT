import { FunctionCallingConfigMode } from '@google/genai'
import { HttpError } from '../errors/HttpError.js'
import { CLOUDFLARE_DEFAULT_MODEL } from './cloudflarePlanner.js'
import { createGeminiClient, GEMINI_MODEL } from './geminiPlanner.js'

const MAX_PROPOSED_CHANGES = 25

const GEMINI_TOOL = {
  name: 'propose_task_changes',
  description: 'Proposes task changes without applying them.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      changes: {
        type: 'array',
        minItems: 1,
        maxItems: MAX_PROPOSED_CHANGES,
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['remove', 'update', 'reschedule', 'add'] },
            taskId: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            dueDate: { type: 'string' },
            priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            reason: { type: 'string' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['changes'],
    additionalProperties: false,
  },
}

const CLOUDFLARE_TOOL = {
  type: 'function',
  function: {
    name: GEMINI_TOOL.name,
    description: GEMINI_TOOL.description,
    parameters: {
      type: 'object',
      properties: {
        changes: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_PROPOSED_CHANGES,
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['remove', 'update', 'reschedule', 'add'] },
              taskId: { type: 'string' },
              title: { type: 'string' },
              description: { type: 'string' },
              dueDate: { type: 'string' },
              priority: { type: 'string', enum: ['low', 'medium', 'high'] },
              reason: { type: 'string' },
            },
            required: ['action'],
            additionalProperties: false,
          },
        },
      },
      required: ['changes'],
      additionalProperties: false,
    },
  },
}

function invalidModelResponse(provider) {
  return new HttpError(
    502,
    `${provider}_INVALID_RESPONSE`,
    'The AI could not prepare a valid task-change proposal. Please try again.',
  )
}

function validateChangeEnvelope(value, provider) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !Array.isArray(value.changes) ||
    value.changes.length < 1 ||
    value.changes.length > MAX_PROPOSED_CHANGES
  ) {
    throw invalidModelResponse(provider)
  }
  return value
}

export function createGeminiTaskChangePlanner({
  apiKeyProvider = () => process.env.GEMINI_API_KEY,
  clientFactory = (apiKey) => createGeminiClient(apiKey),
  model = GEMINI_MODEL,
} = {}) {
  return async function generateTaskChanges({
    instructions,
    goal,
    tasks,
    rescheduleOnly = false,
  }) {
    const apiKey = apiKeyProvider()?.trim()
    if (!apiKey) {
      throw new HttpError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'AI planning is unavailable because the Gemini API key is not configured.',
      )
    }

    let response
    try {
      const client = clientFactory(apiKey)
      response = await client.models.generateContent({
        model,
        contents: JSON.stringify({ instructions, goal, tasks }),
        config: {
          systemInstruction: rescheduleOnly
            ? 'Prepare a structured rescheduling proposal using only the supplied goal and tasks. Follow the explicit rescheduling scope and requested date in the instructions. Use only reschedule actions, preserve task IDs and task order, never change completed tasks or the goal deadline, and do not add, remove, or edit task content. Use valid YYYY-MM-DD dates, respect the goal deadline when present, and give a concise reason for every proposed date. If the requested date creates an unavoidable scheduling conflict, you may recommend broader replanning, but clearly explain the conflict and require the user to approve the preview. Do not apply changes.'
            : 'Interpret the user’s productivity instruction against only the supplied goal tasks. Return a structured proposal for additions, removals, modifications, or rescheduling. Use supplied task IDs exactly; task numbers are 1-based in the given list. Never change completed tasks. Do not apply changes. Use YYYY-MM-DD dates within the goal period and give specific reasons.',
          automaticContinuation: false,
          maxOutputTokens: 2048,
          tools: [{ functionDeclarations: [GEMINI_TOOL] }],
          toolConfig: {
            functionCallingConfig: {
              mode: FunctionCallingConfigMode.ANY,
              allowedFunctionNames: [GEMINI_TOOL.name],
            },
          },
        },
      })
    } catch {
      throw new HttpError(
        502,
        'GEMINI_UNAVAILABLE',
        'The Gemini planner could not prepare a task-change proposal. Please try again.',
      )
    }

    const candidates = response?.candidates
    const parts = candidates?.length === 1
      ? candidates[0]?.content?.parts
      : undefined
    const calls = Array.isArray(parts)
      ? parts
          .filter((part) => part && 'functionCall' in part)
          .map((part) => part.functionCall)
      : []
    if (
      calls.length !== 1 ||
      calls[0]?.name !== GEMINI_TOOL.name
    ) {
      throw invalidModelResponse('GEMINI')
    }
    return validateChangeEnvelope(calls[0].args, 'GEMINI')
  }
}

function parseCloudflareArguments(value) {
  let parsed = value
  for (let depth = 0; typeof parsed === 'string' && depth < 2; depth += 1) {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      throw invalidModelResponse('CLOUDFLARE')
    }
  }
  return parsed
}

export function createCloudflareTaskChangePlanner({
  accountIdProvider = () => process.env.CLOUDFLARE_ACCOUNT_ID,
  apiTokenProvider = () => process.env.CLOUDFLARE_API_TOKEN,
  modelProvider = () =>
    process.env.CLOUDFLARE_AI_MODEL || CLOUDFLARE_DEFAULT_MODEL,
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 60_000,
} = {}) {
  return async function generateTaskChanges({ instructions, goal, tasks }) {
    const accountId = accountIdProvider()?.trim()
    const apiToken = apiTokenProvider()?.trim()
    const model = modelProvider()?.trim()
    if (!accountId || !apiToken || !model) {
      throw new HttpError(
        503,
        'CLOUDFLARE_NOT_CONFIGURED',
        'Cloudflare AI is unavailable because it is not configured.',
      )
    }

    let response
    try {
      response = await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
          accountId,
        )}/ai/v1/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'system',
                content:
                  'Interpret the user’s productivity instruction against only the supplied goal tasks. Return a structured proposal for additions, removals, modifications, or rescheduling. Use supplied task IDs exactly; task numbers are 1-based in the given list. Never change completed tasks. Do not apply changes. Use YYYY-MM-DD dates within the goal period and give specific reasons.',
              },
              {
                role: 'user',
                content: JSON.stringify({ instructions, goal, tasks }),
              },
            ],
            tools: [CLOUDFLARE_TOOL],
            tool_choice: 'required',
          }),
          signal: AbortSignal.timeout(timeoutMs),
        },
      )
    } catch {
      throw new HttpError(
        502,
        'CLOUDFLARE_UNAVAILABLE',
        'Cloudflare AI could not prepare a task-change proposal. Please try again.',
      )
    }

    if (!response.ok) {
      const status = response.status
      if (status === 429) {
        throw new HttpError(
          429,
          'CLOUDFLARE_RATE_LIMITED',
          'Cloudflare AI is temporarily rate-limited. Please try again later.',
        )
      }
      throw new HttpError(
        status === 401 || status === 403 ? 503 : 502,
        status === 401 || status === 403
          ? 'CLOUDFLARE_CONFIGURATION_ERROR'
          : 'CLOUDFLARE_UNAVAILABLE',
        'Cloudflare AI could not prepare a task-change proposal. Please try again.',
      )
    }

    let payload
    try {
      payload = await response.json()
    } catch {
      throw invalidModelResponse('CLOUDFLARE')
    }
    const calls = payload?.choices?.[0]?.message?.tool_calls
    if (
      !Array.isArray(calls) ||
      calls.length !== 1 ||
      calls[0]?.type !== 'function' ||
      calls[0]?.function?.name !== CLOUDFLARE_TOOL.function.name
    ) {
      throw invalidModelResponse('CLOUDFLARE')
    }
    return validateChangeEnvelope(
      parseCloudflareArguments(calls[0].function.arguments),
      'CLOUDFLARE',
    )
  }
}

export const generateGeminiTaskChanges = createGeminiTaskChangePlanner()
export const generateCloudflareTaskChanges = createCloudflareTaskChangePlanner()
