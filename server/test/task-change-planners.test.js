import assert from 'node:assert/strict'
import test from 'node:test'
import { FunctionCallingConfigMode } from '@google/genai'
import {
  createCloudflareTaskChangePlanner,
  createGeminiTaskChangePlanner,
} from '../services/taskChangePlanners.js'

const plannerContext = {
  instructions: 'Reschedule task 1.',
  goal: { title: 'Ship a product', targetDate: '2027-03-31' },
  tasks: [
    {
      taskNumber: 1,
      taskId: 'task-one',
      title: 'Prepare the release',
      dueDate: '2027-01-01',
      status: 'pending',
    },
  ],
}

const proposedChanges = {
  changes: [
    {
      action: 'reschedule',
      taskId: 'task-one',
      dueDate: '2027-01-02',
      reason: 'Move the release preparation forward.',
    },
  ],
}

test('Gemini task-change planner requests structured changes without applying them', async () => {
  let request
  const generate = createGeminiTaskChangePlanner({
    apiKeyProvider: () => 'test-key',
    clientFactory: () => ({
      models: {
        async generateContent(options) {
          request = options
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'propose_task_changes',
                        args: proposedChanges,
                      },
                    },
                  ],
                },
              },
            ],
          }
        },
      },
    }),
  })

  assert.deepEqual(await generate(plannerContext), proposedChanges)
  assert.deepEqual(JSON.parse(request.contents), plannerContext)
  assert.equal(
    request.config.toolConfig.functionCallingConfig.mode,
    FunctionCallingConfigMode.ANY,
  )
  assert.equal(
    request.config.tools[0].functionDeclarations[0].name,
    'propose_task_changes',
  )
  assert.match(request.config.systemInstruction, /Do not apply changes/)
})

test('Cloudflare task-change planner requests and parses structured changes', async () => {
  let request
  const generate = createCloudflareTaskChangePlanner({
    accountIdProvider: () => 'test-account',
    apiTokenProvider: () => 'test-token',
    fetchImpl: async (_url, init) => {
      request = JSON.parse(init.body)
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    type: 'function',
                    function: {
                      name: 'propose_task_changes',
                      arguments: JSON.stringify(proposedChanges),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    },
  })

  assert.deepEqual(await generate(plannerContext), proposedChanges)
  assert.equal(request.tool_choice, 'required')
  assert.equal(request.tools[0].function.name, 'propose_task_changes')
  assert.deepEqual(
    JSON.parse(request.messages[1].content),
    plannerContext,
  )
})

test('both task-change planners reject malformed structured output', async () => {
  const invalidGemini = createGeminiTaskChangePlanner({
    apiKeyProvider: () => 'test-key',
    clientFactory: () => ({
      models: {
        async generateContent() {
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'propose_task_changes',
                        args: { changes: [] },
                      },
                    },
                  ],
                },
              },
            ],
          }
        },
      },
    }),
  })
  const invalidCloudflare = createCloudflareTaskChangePlanner({
    accountIdProvider: () => 'test-account',
    apiTokenProvider: () => 'test-token',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    type: 'function',
                    function: {
                      name: 'propose_task_changes',
                      arguments: JSON.stringify({ changes: [] }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
  })

  await assert.rejects(invalidGemini(plannerContext), {
    code: 'GEMINI_INVALID_RESPONSE',
  })
  await assert.rejects(invalidCloudflare(plannerContext), {
    code: 'CLOUDFLARE_INVALID_RESPONSE',
  })
})
