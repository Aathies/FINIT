import 'dotenv/config'
import { performance } from 'node:perf_hooks'
import { GoogleGenAI } from '@google/genai'

const startedAt = performance.now()
console.log('Request started')

try {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    const error = new Error()
    error.name = 'MissingApiKeyError'
    throw error
  }

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { fetch: globalThis.fetch },
  })
  await client.models.generateContent({
    model: 'gemini-helium',
    contents: 'Reply with the single word OK.',
    config: {
      automaticContinuation: false,
      maxOutputTokens: 16,
      thinkingConfig: { thinkingLevel: 'minimal' },
      httpOptions: {
        retryOptions: { attempts: 1 },
      },
    },
  })

  console.log('Request completed')
} catch (error) {
  console.log('Request failed')

  const errorName =
    typeof error?.name === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(error.name)
      ? error.name
      : 'Error'
  console.log(`Error name: ${errorName}`)

  const httpStatus = Number(error?.status ?? error?.statusCode)
  if (Number.isInteger(httpStatus) && httpStatus > 0) {
    console.log(`HTTP status: ${httpStatus}`)
  }

  process.exitCode = 1
} finally {
  console.log(`Elapsed milliseconds: ${Math.round(performance.now() - startedAt)}`)
}
