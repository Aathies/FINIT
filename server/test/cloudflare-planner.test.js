import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CLOUDFLARE_DEFAULT_MODEL,
  createCloudflarePlanner,
  MAX_FAST_GENERATED_TASKS,
} from '../services/cloudflarePlanner.js'
import { validateFastGeneratedTasks } from '../validation/fastAiPlan.js'

const context = {
  goal: {
    title: 'Build a portfolio',
    description: 'Publish practical work.',
    startDate: '2026-12-30',
    targetDate: '2027-01-31',
    status: 'active',
  },
  currentDate: '2026-12-30',
  planningStartDate: '2026-12-30',
  timezone: 'UTC',
  existingTasks: [{ title: 'Choose a platform', dueDate: '2026-12-31', status: 'pending' }],
}

function functionCall(argumentsValue, id = 'call_plan', name = 'create_tasks') {
  return {
    id,
    type: 'function',
    function: { name, arguments: argumentsValue },
  }
}

function completion(toolCalls, content = null) {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-test',
      choices: [
        {
          finish_reason: 'tool_calls',
          index: 0,
          message: {
            role: 'assistant',
            content,
            tool_calls: toolCalls,
          },
        },
      ],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )
}

function response(args = { tasks: [{ title: 'Outline a project', date: '2026-12-30' }] }) {
  return completion([functionCall(JSON.stringify(args))])
}

function plannerWith(fetchImpl, options = {}) {
  return createCloudflarePlanner({
    accountIdProvider: () => 'test-account',
    apiTokenProvider: () => 'test-token',
    modelProvider: () => CLOUDFLARE_DEFAULT_MODEL,
    fetchImpl,
    ...options,
  })
}

test('Cloudflare planner requires account and token configuration without making a request', async () => {
  let called = false
  const generate = createCloudflarePlanner({
    accountIdProvider: () => '',
    apiTokenProvider: () => 'test-token',
    fetchImpl: async () => {
      called = true
    },
  })

  await assert.rejects(generate(context), {
    statusCode: 503,
    code: 'CLOUDFLARE_NOT_CONFIGURED',
  })
  assert.equal(called, false)
})

test('Cloudflare planner sends required function calling and parses its JSON arguments', async () => {
  let requestUrl
  let requestInit
  let requestedTimeout
  const originalTimeout = AbortSignal.timeout
  AbortSignal.timeout = (milliseconds) => {
    requestedTimeout = milliseconds
    return originalTimeout.call(AbortSignal, milliseconds)
  }
  const generate = plannerWith(async (url, init) => {
    requestUrl = url
    requestInit = init
    return response()
  })

  let result
  try {
    result = await generate(context)
  } finally {
    AbortSignal.timeout = originalTimeout
  }
  const body = JSON.parse(requestInit.body)
  assert.deepEqual(result, {
    tasks: [{ title: 'Outline a project', date: '2026-12-30' }],
  })
  assert.equal(
    requestUrl,
    'https://api.cloudflare.com/client/v4/accounts/test-account/ai/v1/chat/completions',
  )
  assert.equal(requestInit.method, 'POST')
  assert.equal(requestInit.headers.Authorization, 'Bearer test-token')
  assert.equal(body.model, CLOUDFLARE_DEFAULT_MODEL)
  assert.equal(body.tool_choice, 'required')
  assert.equal(body.tools[0].function.name, 'create_tasks')
  assert.equal(body.tools[0].function.parameters.properties.tasks.maxItems, MAX_FAST_GENERATED_TASKS)
  assert.deepEqual(JSON.parse(body.messages[1].content), context)
  assert.equal(requestedTimeout, 60_000)
  assert.ok(requestInit.signal instanceof AbortSignal)
})

test('Cloudflare planner normalizes object arguments, date aliases, nested JSON, and accompanying text', async () => {
  const payload = completion(
    [
      functionCall({
        tasks: [{ title: 'Outline a project', dueDate: '2026-12-30' }],
      }),
      functionCall(
        JSON.stringify(
          JSON.stringify({
            tasks: JSON.stringify([
              { title: 'Draft the project story', date: '2027-01-10' },
            ]),
          }),
        ),
        'call_second',
      ),
    ],
    'I prepared the task plan.',
  )
  const generate = plannerWith(async () => payload)

  assert.deepEqual(await generate(context), {
    tasks: [
      { title: 'Outline a project', date: '2026-12-30' },
      { title: 'Draft the project story', date: '2027-01-10' },
    ],
  })
})

test('Cloudflare planner rejects malformed, missing, multiple, and unexpected function calls', async () => {
  const invalidResponses = [
    { choices: [] },
    { choices: [{ message: { tool_calls: [] } }] },
    {
      choices: [
        {
          message: {
            tool_calls: [
              {
                type: 'function',
                function: { name: 'other_function', arguments: '{"tasks":[]}' },
              },
            ],
          },
        },
      ],
    },
    {
      choices: [
        {
          message: {
            tool_calls: [
              { type: 'function', function: { name: 'create_tasks', arguments: '{' } },
            ],
          },
        },
      ],
    },
    {
      choices: [
        {
          message: {
            tool_calls: [
              functionCall(JSON.stringify({ tasks: [{ title: 'Valid', date: '2026-12-30' }] })),
              functionCall('{}', 'call_unexpected', 'other_function'),
            ],
          },
        },
      ],
    },
  ]

  for (const payload of invalidResponses) {
    const generate = plannerWith(
      async () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    )
    await assert.rejects(generate(context), {
      statusCode: 502,
      code: 'CLOUDFLARE_INVALID_RESPONSE',
    })
  }
})

test('Cloudflare function arguments reject invalid dates, missing fields, empty and excessive tasks', async () => {
  const invalidArguments = [
    { tasks: [] },
    { tasks: [{ title: 'No date' }] },
    { tasks: [{ title: '', date: '2026-12-30' }] },
    { tasks: [{ title: 'Bad date', date: '2027-02-30' }] },
    { tasks: [{ title: 'Null date', date: null }] },
    { tasks: [{ title: 'Unexpected field', date: '2026-12-30', notes: 'extra' }] },
    { tasks: 'not a task list' },
    42,
    {
      tasks: Array.from({ length: MAX_FAST_GENERATED_TASKS + 1 }, (_, index) => ({
        title: `Task ${index + 1}`,
        date: '2026-12-30',
      })),
    },
  ]
  for (const args of invalidArguments) {
    await assert.rejects(plannerWith(async () => response(args))(context), {
      statusCode: 502,
      code: 'CLOUDFLARE_INVALID_RESPONSE',
    })
  }
})

test('Fast task validation enforces goal period and duplicate titles', () => {
  const options = {
    startDate: '2026-12-30',
    currentDate: '2026-12-30',
    targetDate: '2027-01-31',
    existingTasks: [{ title: 'Existing task' }],
  }
  const valid = validateFastGeneratedTasks(
    { tasks: [{ title: ' Outline ', date: '2027-01-10' }] },
    options,
  )
  assert.deepEqual(valid, [{ title: 'Outline', dueDate: '2027-01-10' }])

  for (const task of [
    { title: 'Too early', date: '2026-12-29' },
    { title: 'Too late', date: '2027-02-01' },
    { title: 'Invalid calendar date', date: '2027-02-30' },
    { title: 'Existing task', date: '2027-01-10' },
  ]) {
    assert.throws(
      () => validateFastGeneratedTasks({ tasks: [task] }, options),
      { statusCode: 502, code: 'CLOUDFLARE_INVALID_RESPONSE' },
    )
  }
})

test('Cloudflare HTTP errors, rate limits, timeouts, and network failures are safe', async () => {
  for (const [status, expectedStatus, expectedCode] of [
    [401, 503, 'CLOUDFLARE_CONFIGURATION_ERROR'],
    [403, 503, 'CLOUDFLARE_CONFIGURATION_ERROR'],
    [429, 429, 'CLOUDFLARE_RATE_LIMITED'],
    [500, 502, 'CLOUDFLARE_UNAVAILABLE'],
  ]) {
    await assert.rejects(
      plannerWith(async () => new Response('', { status }))(context),
      { statusCode: expectedStatus, code: expectedCode },
    )
  }

  await assert.rejects(
    plannerWith(async () => {
      const error = new Error('Timed out')
      error.name = 'TimeoutError'
      throw error
    })(context),
    { statusCode: 504, code: 'CLOUDFLARE_TIMEOUT' },
  )
  await assert.rejects(
    plannerWith(async () => {
      throw new Error('network failure')
    })(context),
    { statusCode: 502, code: 'CLOUDFLARE_UNAVAILABLE' },
  )
})
