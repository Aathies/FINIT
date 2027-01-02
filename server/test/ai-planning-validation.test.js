import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertProductivityIntent,
  parseTaskPlanRequest,
  validateTaskNumberReferences,
  validateTaskPlanConstraints,
} from '../validation/aiPlanning.js'
import { validateGeneratedTasks } from '../validation/aiPlan.js'
import { validateFastGeneratedTasks } from '../validation/fastAiPlan.js'

test('custom task requests parse exact counts and one-based explicit positions', () => {
  assert.deepEqual(
    parseTaskPlanRequest({
      instructions:
        'I want 25 tasks. Task 12 should be Email Verification. The last task should be Video Generation.',
    }),
    {
      taskCount: 25,
      instructions:
        'I want 25 tasks. Task 12 should be Email Verification. The last task should be Video Generation.',
      positionedTasks: [
        { position: 12, title: 'Email Verification' },
        { position: 25, title: 'Video Generation' },
      ],
    },
  )
  assert.deepEqual(
    parseTaskPlanRequest({
      instructions:
        'Create exactly 2 tasks. Task 1 should be "Scope" and task 2 should be Ship.',
    }).positionedTasks,
    [
      { position: 1, title: 'Scope' },
      { position: 2, title: 'Ship' },
    ],
  )
  assert.deepEqual(
    parseTaskPlanRequest({
      instructions: 'Task 12 should be Email Verification.',
    }),
    {
      taskCount: undefined,
      instructions: 'Task 12 should be Email Verification.',
      positionedTasks: [{ position: 12, title: 'Email Verification' }],
    },
  )
})

test('custom task requests reject impossible counts and contradictory positions', () => {
  for (const taskCount of [0, -1, 26]) {
    assert.throws(
      () => parseTaskPlanRequest({ taskCount }),
      { code: 'INVALID_TASK_COUNT' },
    )
  }
  assert.throws(
    () =>
      parseTaskPlanRequest({
        taskCount: 12,
        instructions: 'I want 25 tasks.',
      }),
    { code: 'CONTRADICTORY_TASK_COUNT' },
  )
  assert.throws(
    () =>
      parseTaskPlanRequest({
        taskCount: 2,
        instructions: 'Task 3 should be Out of range.',
      }),
    { code: 'INVALID_TASK_POSITION' },
  )
  assert.throws(
    () =>
      parseTaskPlanRequest({
        instructions: 'Task 0 should be First.',
      }),
    { code: 'INVALID_TASK_POSITION' },
  )
  assert.throws(
    () =>
      parseTaskPlanRequest({
        instructions: 'Task 1 should be.',
      }),
    { code: 'INVALID_TASK_POSITION' },
  )
  assert.throws(
    () =>
      parseTaskPlanRequest({
        instructions: 'Create 26 tasks.',
      }),
    { code: 'INVALID_TASK_COUNT' },
  )
  assert.throws(
    () =>
      parseTaskPlanRequest({
        instructions:
          'I want 2 tasks. Task 1 should be First. Task 1 should be Different.',
      }),
    { code: 'CONTRADICTORY_TASK_POSITION' },
  )
})

test('shared task constraints enforce exact counts and requested positions', () => {
  const tasks = Array.from({ length: 25 }, (_, index) => ({
    title:
      index === 11
        ? 'Email Verification'
        : index === 24
          ? 'Video Generation'
          : `Task ${index + 1}`,
  }))
  assert.equal(
    validateTaskPlanConstraints(tasks, {
      taskCount: 25,
      positionedTasks: [
        { position: 12, title: 'Email Verification' },
        { position: 25, title: 'Video Generation' },
      ],
    }).length,
    25,
  )
  assert.throws(
    () => validateTaskPlanConstraints(tasks.slice(0, 24), { taskCount: 25 }),
    { code: 'AI_TASK_COUNT_MISMATCH' },
  )
  assert.throws(
    () =>
      validateTaskPlanConstraints(tasks, {
        positionedTasks: [{ position: 12, title: 'Wrong position' }],
      }),
    { code: 'AI_TASK_POSITION_MISMATCH' },
  )
})

test('Gemini and Cloudflare share exact 25-task position validation', () => {
  const taskCount = 25
  const positionedTasks = [
    { position: 12, title: 'Email Verification' },
    { position: 25, title: 'Video Generation' },
  ]
  const titles = Array.from({ length: taskCount }, (_, index) =>
    index === 11
      ? 'Email Verification'
      : index === 24
        ? 'Video Generation'
        : `Plan task ${index + 1}`,
  )
  const geminiTasks = titles.map((title) => ({
    title,
    description: `Complete ${title}.`,
    date: '2027-01-01',
    priority: 'medium',
  }))
  const cloudflareTasks = titles.map((title) => ({
    title,
    date: '2027-01-01',
  }))
  const options = {
    startDate: '2027-01-01',
    currentDate: '2027-01-01',
    targetDate: '2027-02-01',
    taskCount,
    positionedTasks,
  }

  assert.equal(validateGeneratedTasks({ tasks: geminiTasks }, options).length, 25)
  assert.equal(
    validateFastGeneratedTasks({ tasks: cloudflareTasks }, options).length,
    25,
  )
})

test('productivity intent guard rejects unrelated questions without blocking task requests', () => {
  for (const question of [
    'What is the time?',
    'What is my age?',
    'Explain general knowledge unrelated to my tasks.',
  ]) {
    assert.throws(() => assertProductivityIntent(question), {
      code: 'UNSUPPORTED_AI_INTENT',
    })
  }
  assert.doesNotThrow(() =>
    assertProductivityIntent('Create a task to learn time zones.'),
  )
  assert.doesNotThrow(() =>
    assertProductivityIntent('Task 13 is not needed; change task 18 to Deployment.'),
  )
})

test('task references validate against the actual task count', () => {
  const tasks = Array.from({ length: 25 }, (_, index) => ({ id: index + 1 }))
  assert.deepEqual(
    validateTaskNumberReferences('Remove task 13 and update task 18.', tasks),
    [13, 18],
  )
  for (const taskNumber of [43, 0, -2]) {
    assert.throws(
      () => validateTaskNumberReferences(`Change task ${taskNumber}.`, tasks),
      {
        code: 'INVALID_TASK_NUMBER',
        message: `You currently have 25 tasks, so task ${taskNumber} does not exist. Please choose a task number between 1 and 25 or ask to add a task.`,
      },
    )
  }
})
