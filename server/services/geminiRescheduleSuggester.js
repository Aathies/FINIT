import { FunctionCallingConfigMode } from '@google/genai'
import { HttpError } from '../errors/HttpError.js'
import { createGeminiClient, GEMINI_MODEL } from './geminiPlanner.js'
import { parseDateOnly } from '../validation/resources.js'

const SUGGEST_RESCHEDULES_TOOL = {
  name: 'suggest_reschedules',
  description: 'Suggests new due dates for the supplied overdue tasks.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taskId: { type: 'string' },
            dueDate: { type: 'string', description: 'Suggested date in YYYY-MM-DD format.' },
          },
          required: ['taskId', 'dueDate'],
          additionalProperties: false,
        },
      },
    },
    required: ['tasks'],
    additionalProperties: false,
  },
}

function invalidSuggestions() {
  return new HttpError(
    502,
    'INVALID_RESCHEDULE_SUGGESTIONS',
    'The AI could not provide valid reschedule suggestions. Please try again.',
  )
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function createGeminiRescheduleSuggester({
  apiKeyProvider = () => process.env.GEMINI_API_KEY,
  clientFactory = createGeminiClient,
  model = GEMINI_MODEL,
} = {}) {
  return async function suggestReschedules({ tasks, today, timezone }) {
    const apiKey = apiKeyProvider()?.trim()
    if (!apiKey) {
      throw new HttpError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'AI rescheduling is unavailable because the Gemini API key is not configured.',
      )
    }

    const contents = JSON.stringify({
      today,
      timezone,
      tasks: tasks.map(({ taskId, title, dueDate }) => ({
        taskId,
        title,
        dueDate,
      })),
    })

    let response
    try {
      const client = clientFactory(apiKey)
      response = await client.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction:
            'Suggest a realistic new due date for each supplied overdue task. Use today or a future calendar date in the user timezone. Do not omit, duplicate, rename, or add tasks. Call suggest_reschedules exactly once. These are suggestions only and will not be applied automatically.',
          automaticContinuation: false,
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingLevel: 'minimal' },
          tools: [{ functionDeclarations: [SUGGEST_RESCHEDULES_TOOL] }],
          toolConfig: {
            functionCallingConfig: {
              mode: FunctionCallingConfigMode.ANY,
              allowedFunctionNames: ['suggest_reschedules'],
            },
          },
        },
      })
    } catch {
      throw new HttpError(
        502,
        'GEMINI_RESCHEDULE_UNAVAILABLE',
        'AI rescheduling is temporarily unavailable. Please try again.',
      )
    }

    const candidates = response?.candidates
    const parts =
      Array.isArray(candidates) && candidates.length === 1
        ? candidates[0]?.content?.parts
        : null
    const calls = Array.isArray(parts)
      ? parts
          .filter((part) => part && Object.hasOwn(part, 'functionCall'))
          .map((part) => part.functionCall)
      : []
    if (
      calls.length !== 1 ||
      !isRecord(calls[0]) ||
      calls[0].name !== 'suggest_reschedules' ||
      !isRecord(calls[0].args) ||
      Object.keys(calls[0].args).length !== 1 ||
      !Array.isArray(calls[0].args.tasks) ||
      calls[0].args.tasks.length !== tasks.length
    ) {
      throw invalidSuggestions()
    }

    const requestedTasks = new Map(tasks.map((task) => [task.taskId, task]))
    const seenTaskIds = new Set()
    const suggestions = calls[0].args.tasks.map((suggestion) => {
      if (
        !isRecord(suggestion) ||
        Object.keys(suggestion).length !== 2 ||
        typeof suggestion.taskId !== 'string' ||
        typeof suggestion.dueDate !== 'string' ||
        !requestedTasks.has(suggestion.taskId) ||
        seenTaskIds.has(suggestion.taskId)
      ) {
        throw invalidSuggestions()
      }

      try {
        parseDateOnly(suggestion.dueDate, 'Suggested due date')
      } catch {
        throw invalidSuggestions()
      }
      if (suggestion.dueDate < today) {
        throw invalidSuggestions()
      }

      seenTaskIds.add(suggestion.taskId)
      return {
        taskId: suggestion.taskId,
        dueDate: suggestion.dueDate,
      }
    })

    return suggestions
  }
}

export const suggestReschedules = createGeminiRescheduleSuggester()
