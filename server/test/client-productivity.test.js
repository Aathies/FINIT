import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateGoalProgress,
  calculateGoalProgressByGoal,
} from '../../client/src/utils/goalProgress.js'
import { formatTaskNumber } from '../../client/src/utils/taskNumber.js'

test('goal progress counts every linked task regardless of task or goal dates', () => {
  const tasks = [
    { goalId: 'goal-1', dueDate: '2026-04-10', status: 'completed' },
    { goalId: 'goal-1', dueDate: '2999-01-01', status: 'pending' },
    { goalId: null, dueDate: '2026-04-10', status: 'completed' },
  ]
  const goal = { id: 'goal-1', targetDate: '2026-06-01', status: 'active' }

  assert.deepEqual(calculateGoalProgress(tasks.slice(0, 2)), {
    completedTaskCount: 1,
    totalTaskCount: 2,
    progress: 50,
  })
  assert.deepEqual(calculateGoalProgressByGoal([goal], tasks)[0], {
    ...goal,
    completedTaskCount: 1,
    totalTaskCount: 2,
    progress: 50,
  })
})

test('task numbering remains sequential after task removal or filtering', () => {
  const tasks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const visibleTasks = tasks.filter((task) => task.id !== 'b')

  assert.deepEqual(visibleTasks.map((_, index) => formatTaskNumber(index)), [
    '01',
    '02',
  ])
  assert.deepEqual(
    visibleTasks
      .filter((task) => task.id !== 'a')
      .map((_, index) => formatTaskNumber(index)),
    ['01'],
  )
})
