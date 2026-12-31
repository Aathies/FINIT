import assert from 'node:assert/strict'
import test from 'node:test'
import { FunctionCallingConfigMode } from '@google/genai'
import {
  createGeminiPlanner,
  GEMINI_MODEL,
  MAX_OUTPUT_TOKENS,
} from '../services/geminiPlanner.js'
import { validateGeneratedTasks } from '../validation/aiPlan.js'

const context = {
  goal: {
    title: 'Build a portfolio',
    description: 'Publish three polished projects.',
    startDate: '2026-12-30',
    targetDate: '2027-03-31',
    status: 'active',
  },
  currentDate: '2026-12-30',
  planningStartDate: '2026-12-30',
  timezone: 'America/Los_Angeles',
  existingTasks: [{ title: 'Choose a portfolio platform', status: 'completed' }],
}

const validTask = {
  title: 'Outline the first project',
  description: 'Write a brief describing its audience, problem, and intended outcome.',
  date: '2026-12-30',
  priority: 'high',
}

function functionResponse(args = { tasks: [validTask] }) {
  return {
    candidates: [
      {
        content: {
          parts: [{ functionCall: { name: 'create_tasks', args } }],
        },
      },
    ],
  }
}

function plannerWithClient(client, options = {}) {
  return createGeminiPlanner({
    apiKeyProvider: () => 'test-key',
    clientFactory: () => client,
    ...options,
  })
}

test('Gemini planner requires a server API key without constructing a client', async () => {
  let clientCreated = false
  const generate = createGeminiPlanner({
    apiKeyProvider: () => '',
    clientFactory() {
      clientCreated = true
    },
  })

  await assert.rejects(generate(context), {
    statusCode: 503,
    code: 'GEMINI_NOT_CONFIGURED',
  })
  assert.equal(clientCreated, false)
})

test('GenerateContent uses the verified function-calling request configuration', async () => {
  let request
  const args = { tasks: [validTask] }
  const generate = plannerWithClient({
    models: {
      async generateContent(parameters) {
        request = parameters
        return functionResponse(args)
      },
    },
  })

  const generated = await generate(context)
  assert.equal(generated, args)
  assert.equal(request.model, 'gemini-helium')
  assert.equal(GEMINI_MODEL, 'gemini-helium')
  assert.deepEqual(JSON.parse(request.contents), {
    ...context,
    taskCountHint: 25,
  })
  assert.match(request.config.systemInstruction, /Call create_tasks exactly once/)
  assert.equal(request.config.automaticContinuation, false)
  assert.equal(request.config.thinkingConfig.thinkingLevel, 'minimal')
  assert.equal(request.config.maxOutputTokens, MAX_OUTPUT_TOKENS)
  assert.equal(request.config.tools.length, 1)

  const declarations = request.config.tools[0].functionDeclarations
  assert.equal(declarations.length, 1)
  assert.equal(declarations[0].name, 'create_tasks')
  assert.deepEqual(declarations[0].parametersJsonSchema.properties.tasks.items.properties.priority.enum, [
    'low',
    'medium',
    'high',
  ])
  assert.equal(declarations[0].parametersJsonSchema.additionalProperties, false)
  assert.equal(
    request.config.toolConfig.functionCallingConfig.mode,
    FunctionCallingConfigMode.ANY,
  )
  assert.deepEqual(
    request.config.toolConfig.functionCallingConfig.allowedFunctionNames,
    ['create_tasks'],
  )
  assert.deepEqual(request.config.httpOptions.retryOptions, { attempts: 1 })
  assert.equal('timeout' in request.config.httpOptions, false)
  assert.equal('abortSignal' in request.config, false)
  assert.equal('tool_choice' in request, false)
  assert.equal('interactions' in request, false)

  const validatedTasks = validateGeneratedTasks(generated, {
    startDate: context.planningStartDate,
    currentDate: context.currentDate,
    targetDate: context.goal.targetDate,
    existingTasks: context.existingTasks,
  })
  assert.equal(validatedTasks.length, 1)
})

test('installed SDK serializes GenerateContent and parses its function-call response', async () => {
  const originalFetch = globalThis.fetch
  let url
  let body
  let fetchAttempts = 0
  globalThis.fetch = async (input, init) => {
    fetchAttempts += 1
    url = String(input)
    body = JSON.parse(init.body)
    if (fetchAttempts === 1) {
      return new Response(
        JSON.stringify({
          error: {
            code: 503,
            message: 'Synthetic service unavailable.',
            status: 'UNAVAILABLE',
          },
        }),
        {
          status: 503,
          headers: { 'content-type': 'application/json' },
        },
      )
    }
    return new Response(JSON.stringify(functionResponse()), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const generate = createGeminiPlanner({
      apiKeyProvider: () => 'test-key',
      retryDelayMs: 0,
    })
    const result = await generate(context)
    assert.deepEqual(result, { tasks: [validTask] })
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(fetchAttempts, 2)
  assert.match(
    url,
    /^https:\/\/generativelanguage\.googleapis\.com\/[^/]+\/models\/gemini-helium:generateContent$/,
  )
  assert.equal(body.generationConfig.maxOutputTokens, MAX_OUTPUT_TOKENS)
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'minimal')
  assert.equal(body.toolConfig.functionCallingConfig.mode, 'ANY')
  assert.deepEqual(body.toolConfig.functionCallingConfig.allowedFunctionNames, [
    'create_tasks',
  ])
  const declaration = body.tools[0].functionDeclarations[0]
  assert.equal(declaration.name, 'create_tasks')
  assert.equal(declaration.parametersJsonSchema.additionalProperties, false)
  assert.equal('tool_choice' in body, false)
})

test('GenerateContent output rejects text, missing, multiple, unexpected, and malformed calls', async () => {
  const responses = [
    { candidates: [{ content: { parts: [{ text: 'Here is your plan.' }] } }] },
    { candidates: [{ content: { parts: [{ text: 'No function call.' }] } }] },
    {
      candidates: [
        {
          content: {
            parts: [
              { functionCall: { name: 'create_tasks', args: { tasks: [validTask] } } },
              { functionCall: { name: 'create_tasks', args: { tasks: [validTask] } } },
            ],
          },
        },
      ],
    },
    {
      candidates: [
        { content: { parts: [{ functionCall: { name: 'other_function', args: {} } }] } },
      ],
    },
    {
      candidates: [
        { content: { parts: [{ functionCall: { name: 'create_tasks', args: [] } }] } },
      ],
    },
    { candidates: [] },
    {
      candidates: [
        { content: { parts: [{ functionCall: { name: 'create_tasks', args: {} } }] } },
        { content: { parts: [{ functionCall: { name: 'create_tasks', args: {} } }] } },
      ],
    },
  ]

  for (const response of responses) {
    const generate = plannerWithClient({
      models: { generateContent: async () => response },
    })
    await assert.rejects(generate(context), {
      statusCode: 502,
      code: 'INVALID_AI_RESPONSE',
    })
  }
})

test('GenerateContent retries only bounded transient HTTP failures', async () => {
  for (const status of [408, 500, 503]) {
    let attempts = 0
    const generate = plannerWithClient(
      {
        models: {
          async generateContent() {
            attempts += 1
            if (attempts === 1) {
              throw { status }
            }
            return functionResponse()
          },
        },
      },
      { retryDelayMs: 0 },
    )

    await generate(context)
    assert.equal(attempts, 2, `HTTP ${status} should be retried once`)
  }

  for (const error of [
    { status: 400 },
    { status: 401 },
    { status: 403 },
    { status: 429 },
    { name: 'TimeoutError', code: 'ETIMEDOUT' },
    { code: 'ECONNRESET' },
  ]) {
    let attempts = 0
    const generate = plannerWithClient(
      {
        models: {
          async generateContent() {
            attempts += 1
            throw error
          },
        },
      },
      { logError() {} },
    )

    if (error.status === 429) {
      await assert.rejects(generate(context), {
        statusCode: 429,
        code: 'GEMINI_RATE_LIMITED',
      })
    } else {
      await assert.rejects(generate(context))
    }
    assert.equal(attempts, 1)
  }
})

test('GenerateContent is not cancelled by an application timeout', async () => {
  let request
  let resolveRequest
  let outcome
  const generate = createGeminiPlanner({
    apiKeyProvider: () => 'test-key',
    clientFactory: () => ({
      models: {
        generateContent(parameters) {
          request = parameters
          return new Promise((resolve) => {
            resolveRequest = resolve
          })
        },
      },
    }),
  })

  const pending = generate(context).then(
    (result) => {
      outcome = { result }
    },
    (error) => {
      outcome = { error }
    },
  )
  await new Promise((resolve) => setTimeout(resolve, 80))

  assert.ok(request)
  assert.equal('timeout' in request.config.httpOptions, false)
  assert.equal('abortSignal' in request.config, false)
  assert.equal(outcome, undefined)

  resolveRequest(functionResponse())
  await pending
  assert.deepEqual(outcome, { result: { tasks: [validTask] } })
})

test('provider error details are extracted from the SDK ApiError without logging its body', async () => {
  let loggedArgs
  const providerPayload = {
    error: {
      code: 400,
      message: 'Unknown field in the request.',
      status: 'INVALID_ARGUMENT',
      details: [{ reason: 'UNKNOWN_FIELD' }],
      prompt: 'must not be logged',
    },
  }
  const error = new Error(JSON.stringify(providerPayload))
  error.name = 'ApiError'
  error.status = 400
  const generate = plannerWithClient(
    { models: { generateContent: async () => Promise.reject(error) } },
    {
      logError(...args) {
        loggedArgs = args
      },
    },
  )

  await assert.rejects(generate(context), {
    statusCode: 502,
    code: 'GEMINI_INVALID_REQUEST',
  })
  assert.equal(loggedArgs[0], 'Gemini planner request failed')
  assert.equal(loggedArgs[1].errorName, 'ApiError')
  assert.equal(loggedArgs[1].httpStatus, 400)
  assert.equal(loggedArgs[1].providerCode, '400')
  assert.equal(loggedArgs[1].providerStatus, 'INVALID_ARGUMENT')
  assert.equal(loggedArgs[1].providerReason, 'UNKNOWN_FIELD')
  assert.equal(loggedArgs[1].providerMessage, 'Unknown field in the request.')
  assert.equal(JSON.stringify(loggedArgs).includes('must not be logged'), false)
  assert.equal(loggedArgs[1].localTimeout, false)
  assert.equal(loggedArgs[1].attempts, 1)
  assert.equal(typeof loggedArgs[1].durationMs, 'number')
})

test('provider diagnostics tolerate absent fields and truncate messages', async () => {
  let missingFields
  const missingFieldsPlanner = plannerWithClient(
    {
      models: {
        async generateContent() {
          const error = new Error()
          error.name = 'ApiError'
          error.status = 400
          throw error
        },
      },
    },
    { logError(_message, fields) { missingFields = fields } },
  )
  await assert.rejects(missingFieldsPlanner(context))
  assert.equal(missingFields.errorName, 'ApiError')
  assert.equal(missingFields.httpStatus, 400)
  assert.equal(missingFields.providerCode, undefined)
  assert.equal(missingFields.providerStatus, undefined)
  assert.equal(missingFields.providerReason, undefined)
  assert.equal(missingFields.providerMessage, undefined)

  let truncated
  const longMessagePlanner = plannerWithClient(
    {
      models: {
        async generateContent() {
          throw { message: 'x'.repeat(500), status: 400 }
        },
      },
    },
    { logError(_message, fields) { truncated = fields } },
  )
  await assert.rejects(longMessagePlanner(context))
  assert.equal(truncated.providerMessage.length, 300)
  assert.equal(truncated.providerMessage, 'x'.repeat(300))
})

test('provider diagnostics redact credentials and goal/task content', async () => {
  const credential = 'planner-api-key-secret'
  const sensitiveGoal = {
    ...context.goal,
    title: 'Private goal title Zeta',
    description: 'Private goal details Theta',
  }
  const sensitiveTasks = [{ title: 'Private task title Kappa', status: 'active' }]
  let diagnostics
  const generate = createGeminiPlanner({
    apiKeyProvider: () => credential,
    clientFactory: () => ({
      models: {
        async generateContent() {
          throw new Error(
            `Invalid request for ${sensitiveGoal.title}; ${sensitiveGoal.description}; ${sensitiveTasks[0].title}; key=${credential}`,
          )
        },
      },
    }),
    logError(_message, fields) {
      diagnostics = fields
    },
  })

  await assert.rejects(
    generate({
      ...context,
      goal: sensitiveGoal,
      existingTasks: sensitiveTasks,
    }),
  )

  const diagnosticText = JSON.stringify(diagnostics)
  for (const privateValue of [
    credential,
    sensitiveGoal.title,
    sensitiveGoal.description,
    sensitiveTasks[0].title,
    'Bearer',
  ]) {
    assert.equal(diagnosticText.includes(privateValue), false)
  }
  assert.match(diagnostics.providerMessage, /\[redacted\]/)
})

test('generated tasks are validated for shape, uniqueness, dates, priority, and count', () => {
  const tasks = validateGeneratedTasks(
    { tasks: [validTask, { ...validTask, title: 'Publish the project', date: '2027-01-15' }] },
    {
      startDate: context.goal.startDate,
      currentDate: context.currentDate,
      targetDate: context.goal.targetDate,
      existingTasks: context.existingTasks,
    },
  )
  assert.equal(tasks.length, 2)
  assert.equal(tasks[0].dueDate, '2026-12-30')
  assert.equal(tasks[1].dueDate, '2027-01-15')

  const validate = (taskList, overrides = {}) =>
    validateGeneratedTasks(
      { tasks: taskList },
      {
        startDate: context.goal.startDate,
        currentDate: context.currentDate,
        targetDate: context.goal.targetDate,
        ...overrides,
      },
    )

  for (const invalidTask of [
    { ...validTask, date: '2027-02-30' },
    { ...validTask, date: '2026-12-29' },
    { ...validTask, date: '2027-04-01' },
    { ...validTask, priority: 'urgent' },
    { ...validTask, description: '' },
    { ...validTask, extra: true },
  ]) {
    assert.throws(() => validate([invalidTask]), {
      statusCode: 502,
      code: 'INVALID_GENERATED_PLAN',
    })
  }

  assert.throws(() => validate([]), { code: 'INVALID_GENERATED_PLAN' })
  assert.throws(
    () =>
      validate(
        Array.from({ length: 26 }, (_, index) => ({
          ...validTask,
          title: `Task ${index + 1}`,
        })),
      ),
    { code: 'INVALID_GENERATED_PLAN' },
  )
  assert.throws(
    () =>
      validate([{ ...validTask, title: 'Choose a portfolio platform' }], {
        existingTasks: context.existingTasks,
      }),
    { code: 'INVALID_GENERATED_PLAN' },
  )
})
