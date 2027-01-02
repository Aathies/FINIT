import assert from 'node:assert/strict'
import test from 'node:test'
import IndividualTaskReminderDelivery from '../models/IndividualTaskReminderDelivery.js'
import TaskReminderDelivery from '../models/TaskReminderDelivery.js'
import {
  createIndividualTaskReminderMailer,
  createTaskReminderMailer,
} from '../services/taskReminderMailer.js'
import { createTaskReminderRunner, getLocalReminderTime } from '../services/taskReminderRunner.js'
import { createTaskReminderScheduler } from '../services/taskReminderScheduler.js'

function fakeQuery(value) {
  return {
    select() {
      return this
    },
    sort() {
      return this
    },
    async lean() {
      return typeof value === 'function' ? value() : value
    },
  }
}

function createFakeDeliveryModel() {
  const records = new Map()
  let nextId = 0

  function key(userId, localDate) {
    return `${String(userId)}:${localDate}`
  }

  function applyUpdate(record, update) {
    Object.assign(record, update.$set || {})
    for (const field of Object.keys(update.$unset || {})) {
      delete record[field]
    }
    for (const [field, amount] of Object.entries(update.$inc || {})) {
      record[field] = (record[field] || 0) + amount
    }
    return record
  }

  return {
    records,
    findOneAndUpdate(filter, update) {
      const record = records.get(key(filter.userId, filter.localDate))
      if (!record) {
        return fakeQuery(null)
      }
      const [failedCondition, expiredCondition] = filter.$or
      const isRetryableFailure =
        record.status === failedCondition.status &&
        record.nextAttemptAt <= failedCondition.nextAttemptAt.$lte
      const isExpiredClaim =
        record.status === expiredCondition.status &&
        record.leaseExpiresAt <= expiredCondition.leaseExpiresAt.$lte
      if (!isRetryableFailure && !isExpiredClaim) {
        return fakeQuery(null)
      }
      return fakeQuery(applyUpdate(record, update))
    },
    async create(fields) {
      const recordKey = key(fields.userId, fields.localDate)
      if (records.has(recordKey)) {
        const error = new Error('Duplicate delivery record.')
        error.code = 11000
        throw error
      }
      const record = { ...fields, _id: `delivery-${++nextId}` }
      records.set(recordKey, record)
      return record
    },
    async updateOne(filter, update) {
      const record = [...records.values()].find(
        (candidate) =>
          candidate._id === filter._id &&
          candidate.status === filter.status,
      )
      if (!record) {
        return { matchedCount: 0 }
      }
      applyUpdate(record, update)
      return { matchedCount: 1 }
    },
  }
}

function createFakeIndividualDeliveryModel() {
  const records = new Map()
  let nextId = 0

  function key(userId, taskId, localDate, scheduledTime) {
    return `${String(userId)}:${String(taskId)}:${localDate}:${scheduledTime}`
  }

  function applyUpdate(record, update) {
    Object.assign(record, update.$set || {})
    for (const field of Object.keys(update.$unset || {})) {
      delete record[field]
    }
    for (const [field, amount] of Object.entries(update.$inc || {})) {
      record[field] = (record[field] || 0) + amount
    }
    return record
  }

  return {
    records,
    find(filter) {
      return fakeQuery(() =>
        [...records.values()].filter((record) => {
          if (
            String(record.userId) !== String(filter.userId) ||
            record.scheduledLocalDate !== filter.scheduledLocalDate ||
            !filter.status.$in.includes(record.status) ||
            record.attempts >= filter.attempts.$lt
          ) {
            return false
          }
          return filter.$or.some((condition) => {
            if (record.status !== condition.status) {
              return false
            }
            const field =
              record.status === 'failed' ? 'nextAttemptAt' : 'leaseExpiresAt'
            return (
              record[field] instanceof Date &&
              record[field] <= condition[field].$lte
            )
          })
        }),
      )
    },
    findOneAndUpdate(filter, update) {
      return fakeQuery(() => {
        const record = records.get(
          key(
            filter.userId,
            filter.taskId,
            filter.scheduledLocalDate,
            filter.scheduledTime,
          ),
        )
        const canRetry =
          record &&
          record.attempts < filter.attempts.$lt &&
          filter.$or.some((condition) => {
            if (record.status !== condition.status) {
              return false
            }
            const field =
              record.status === 'failed' ? 'nextAttemptAt' : 'leaseExpiresAt'
            return (
              record[field] instanceof Date &&
              record[field] <= condition[field].$lte
            )
          })
        return canRetry ? applyUpdate(record, update) : null
      })
    },
    async create(fields) {
      const recordKey = key(
        fields.userId,
        fields.taskId,
        fields.scheduledLocalDate,
        fields.scheduledTime,
      )
      if (records.has(recordKey)) {
        const error = new Error('Duplicate individual delivery record.')
        error.code = 11000
        throw error
      }
      const record = { ...fields, _id: `individual-delivery-${++nextId}` }
      records.set(recordKey, record)
      return record
    },
    async updateOne(filter, update) {
      const record = [...records.values()].find(
        (candidate) =>
          candidate._id === filter._id &&
          candidate.status === filter.status,
      )
      if (!record) {
        return { matchedCount: 0 }
      }
      applyUpdate(record, update)
      return { matchedCount: 1 }
    },
  }
}

function createIndividualReminderFixtures({
  users,
  tasks,
  onSend,
  onDailySend,
}) {
  const dailyDeliveryModel = createFakeDeliveryModel()
  const deliveryModel = createFakeIndividualDeliveryModel()
  const sentEmails = []
  const dailyEmails = []
  const UserModel = {
    find(filter) {
      return fakeQuery(
        users.filter((user) => user.isEmailVerified === filter.isEmailVerified),
      )
    },
  }
  const TaskModel = {
    find(filter) {
      return fakeQuery(
        tasks.filter(
          (task) =>
            String(task.owner) === String(filter.owner) &&
            task.status === filter.status &&
            task.completedAt === filter.completedAt &&
            task.dueDate === filter.dueDate &&
            task.reminderTime,
        ),
      )
    },
    findOne(filter) {
      return fakeQuery(
        tasks.find(
          (task) =>
            String(task._id) === String(filter._id) &&
            String(task.owner) === String(filter.owner) &&
            task.status === filter.status &&
            task.completedAt === filter.completedAt &&
            task.dueDate === filter.dueDate &&
            task.reminderTime === filter.reminderTime,
        ) || null,
      )
    },
  }
  const GoalModel = {
    find(filter) {
      return fakeQuery(
        tasks
          .filter(
            (task) =>
              String(task.owner) === String(filter.owner) &&
              String(task.goalId) === String(filter._id),
          )
          .map((task) => ({ _id: task.goalId, title: task.goalTitle })),
      )
    },
  }
  const run = createTaskReminderRunner({
    UserModel,
    TaskModel,
    GoalModel,
    DeliveryModel: dailyDeliveryModel,
    IndividualDeliveryModel: deliveryModel,
    sendReminderEmail: onDailySend
      ? async (email) => {
          dailyEmails.push(email)
          await onDailySend(email, dailyDeliveryModel)
        }
      : undefined,
    sendIndividualReminderEmail: async (email) => {
      sentEmails.push(email)
      await onSend?.(email, deliveryModel)
    },
    logError() {},
  })

  return { dailyDeliveryModel, dailyEmails, deliveryModel, run, sentEmails }
}

function createReminderFixtures({ users, tasks, onSend }) {
  const deliveryModel = createFakeDeliveryModel()
  const sentEmails = []
  const taskQueries = []
  const goalQueries = []
  const userQueries = []
  const UserModel = {
    find(filter) {
      userQueries.push(filter)
      return fakeQuery(
        users.filter((user) => user.isEmailVerified === filter.isEmailVerified),
      )
    },
  }

  const TaskModel = {
    find(filter) {
      taskQueries.push(filter)
      return fakeQuery(
        tasks.filter(
          (task) =>
            String(task.owner) === String(filter.owner) &&
            task.status === filter.status &&
            task.completedAt === filter.completedAt &&
            task.dueDate === filter.dueDate,
        ),
      )
    },
  }
  const GoalModel = {
    find(filter) {
      goalQueries.push(filter)
      return fakeQuery(
        tasks
          .filter(
            (task) =>
              String(task.owner) === String(filter.owner) &&
              task.goalId &&
              filter._id.$in.includes(String(task.goalId)),
          )
          .map((task) => ({ _id: task.goalId, title: task.goalTitle })),
      )
    },
  }
  const run = createTaskReminderRunner({
    UserModel,
    TaskModel,
    GoalModel,
    DeliveryModel: deliveryModel,
    async sendReminderEmail(email) {
      sentEmails.push(email)
      await onSend?.(email, deliveryModel)
    },
    logError() {},
  })

  return {
    deliveryModel,
    goalQueries,
    run,
    sentEmails,
    taskQueries,
    userQueries,
  }
}

test('local reminder dates use each verified user timezone and date-only task values', async () => {
  const users = [
    {
      _id: 'india-user',
      isEmailVerified: true,
      email: 'india@example.test',
      timezone: 'Asia/Kolkata',
    },
    {
      _id: 'california-user',
      isEmailVerified: true,
      email: 'california@example.test',
      timezone: 'America/Los_Angeles',
    },
    {
      _id: 'unverified-user',
      isEmailVerified: false,
      email: 'unverified@example.test',
      timezone: 'Asia/Kolkata',
    },
  ]
  const tasks = [
    {
      _id: 'india-due-today',
      owner: 'india-user',
      goalId: 'india-goal',
      goalTitle: 'Learn Hindi',
      title: 'Practice vocabulary',
      dueDate: '2027-01-02',
      status: 'pending',
      completedAt: null,
    },
    {
      _id: 'india-second-due-today',
      owner: 'india-user',
      title: 'Read one chapter',
      dueDate: '2027-01-02',
      status: 'pending',
      completedAt: null,
    },
    {
      _id: 'india-completed',
      owner: 'india-user',
      title: 'Already done',
      dueDate: '2027-01-02',
      status: 'completed',
      completedAt: new Date('2027-01-01T00:00:00Z'),
    },
    {
      _id: 'india-completed-at',
      owner: 'india-user',
      title: 'Inconsistent completed task',
      dueDate: '2027-01-02',
      status: 'pending',
      completedAt: new Date('2027-01-01T00:00:00Z'),
    },
    {
      _id: 'india-future',
      owner: 'india-user',
      title: 'Tomorrow',
      dueDate: '2027-01-03',
      status: 'pending',
      completedAt: null,
    },
    {
      _id: 'india-overdue',
      owner: 'india-user',
      title: 'Yesterday',
      dueDate: '2027-01-01',
      status: 'pending',
      completedAt: null,
    },
    {
      _id: 'california-due-today',
      owner: 'california-user',
      goalId: 'california-goal',
      goalTitle: 'Finish portfolio',
      title: 'Review homepage',
      dueDate: '2027-01-01',
      status: 'pending',
      completedAt: null,
    },
    {
      _id: 'another-users-task',
      owner: 'another-user',
      title: 'Private task',
      dueDate: '2027-01-02',
      status: 'pending',
      completedAt: null,
    },
  ]
  const fixtures = createReminderFixtures({ users, tasks })
  const result = await fixtures.run({
    reminderHour: 8,
    now: new Date('2027-01-02T03:00:00.000Z'),
  })

  assert.deepEqual(result, { disabled: false, sent: 2, failed: 0, skipped: 0 })
  assert.deepEqual(
    fixtures.sentEmails.map(({ email, localDate, tasks: emailTasks }) => ({
      email,
      localDate,
      titles: emailTasks.map((task) => task.title),
      goalName: emailTasks[0].goalName,
    })),
    [
      {
        email: 'india@example.test',
        localDate: '2027-01-02',
        titles: ['Practice vocabulary', 'Read one chapter'],
        goalName: 'Learn Hindi',
      },
      {
        email: 'california@example.test',
        localDate: '2027-01-01',
        titles: ['Review homepage'],
        goalName: 'Finish portfolio',
      },
    ],
  )
  assert.ok(
    fixtures.taskQueries.every(
      (query) =>
        query.status === 'pending' &&
        query.completedAt === null &&
        query.owner !== 'unverified-user',
    ),
  )
  assert.deepEqual(
    fixtures.goalQueries.map((query) => String(query.owner)),
    ['india-user', 'california-user'],
  )
  assert.ok(
    fixtures.userQueries.every((query) => query.isEmailVerified === true),
  )
})

test('timezone fallback is Asia/Kolkata for missing or invalid timezone values', () => {
  const now = new Date('2027-01-02T03:00:00.000Z')
  assert.deepEqual(getLocalReminderTime(now, undefined), {
    localDate: '2027-01-02',
    hour: 8,
    minute: '08:30',
  })
  assert.deepEqual(getLocalReminderTime(now, 'Not/A_Timezone'), {
    localDate: '2027-01-02',
    hour: 8,
    minute: '08:30',
  })
})

test('reminders are not sent before the configured local hour', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'due',
        owner: user._id,
        title: 'Due now',
        dueDate: '2027-01-02',
        status: 'pending',
        completedAt: null,
      },
    ],
  })

  const result = await fixtures.run({
    reminderHour: 8,
    now: new Date('2027-01-02T02:29:00.000Z'),
  })

  assert.equal(result.skipped, 1)
  assert.equal(fixtures.sentEmails.length, 0)
  assert.equal(fixtures.deliveryModel.records.size, 0)
})

test('only pending tasks due today are mailed, and a sent reminder is not duplicated', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  let deliveryStatusDuringSmtp
  const fixtures = createReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'due',
        owner: user._id,
        title: 'Due now',
        dueDate: '2027-01-02',
        status: 'pending',
        completedAt: null,
      },
    ],
    onSend(_email, model) {
      deliveryStatusDuringSmtp = model.records.get('user-1:2027-01-02').status
    },
  })
  const now = new Date('2027-01-02T03:00:00.000Z')

  assert.equal((await fixtures.run({ now })).sent, 1)
  assert.equal(deliveryStatusDuringSmtp, 'processing')
  assert.equal(
    (await fixtures.run({ now: new Date(now.getTime() + 60_000) })).skipped,
    1,
  )
  assert.equal(fixtures.sentEmails.length, 1)
  assert.equal(
    fixtures.deliveryModel.records.get('user-1:2027-01-02').status,
    'sent',
  )
})

test('failed SMTP delivery is recorded safely and retried after its backoff', async () => {
  const deliveryModel = createFakeDeliveryModel()
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  let sendAttempts = 0
  const run = createTaskReminderRunner({
    UserModel: {
      find: () => fakeQuery([user]),
    },
    TaskModel: {
      find: () =>
        fakeQuery([
          {
            _id: 'due',
            owner: user._id,
            title: 'Due now',
            dueDate: '2027-01-02',
            status: 'pending',
            completedAt: null,
          },
        ]),
    },
    GoalModel: {
      find: () => fakeQuery([]),
    },
    DeliveryModel: deliveryModel,
    async sendReminderEmail() {
      sendAttempts += 1
      if (sendAttempts === 1) {
        const error = new Error('must not be logged')
        error.code = 'EAUTH'
        throw error
      }
    },
    logError(message, details) {
      assert.equal(message, 'Task reminder email delivery failed.')
      assert.deepEqual(details, { errorCode: 'EAUTH' })
    },
  })
  const firstRun = new Date('2027-01-02T03:00:00.000Z')

  assert.equal((await run({ now: firstRun })).failed, 1)
  const record = deliveryModel.records.get('user-1:2027-01-02')
  assert.equal(record.status, 'failed')
  assert.equal(record.lastErrorCode, 'EAUTH')
  assert.equal(record.attempts, 1)
  assert.equal(record.nextAttemptAt.getTime(), firstRun.getTime() + 5 * 60_000)

  assert.equal(
    (
      await run({
        now: new Date(record.nextAttemptAt.getTime()),
      })
    ).sent,
    1,
  )
  assert.equal(record.status, 'sent')
  assert.equal(record.attempts, 2)
  assert.equal(record.lastErrorCode, undefined)
})

test('concurrent scheduler runs claim only one reminder per user and local date', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'due',
        owner: user._id,
        title: 'Due now',
        dueDate: '2027-01-02',
        status: 'pending',
        completedAt: null,
      },
    ],
  })
  const now = new Date('2027-01-02T03:00:00.000Z')

  const results = await Promise.all([
    fixtures.run({ now }),
    fixtures.run({ now }),
  ])

  assert.equal(results.reduce((total, result) => total + result.sent, 0), 1)
  assert.equal(fixtures.sentEmails.length, 1)
  assert.equal(fixtures.deliveryModel.records.size, 1)
})

test('invalid verified email addresses are skipped', async () => {
  const fixtures = createReminderFixtures({
    users: [
      {
        _id: 'user-1',
        isEmailVerified: true,
        email: 'not-an-email',
        timezone: 'Asia/Kolkata',
      },
    ],
    tasks: [],
  })
  const result = await fixtures.run({
    now: new Date('2027-01-02T03:00:00.000Z'),
  })

  assert.equal(result.skipped, 1)
  assert.equal(fixtures.sentEmails.length, 0)
})

test('task reminder mailer sends one branded email with escaped task and goal details', async () => {
  let transportSettings
  let message
  const sendReminder = createTaskReminderMailer(
    {
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: 'smtp-user',
      pass: 'smtp-password',
      from: 'no-reply@example.test',
    },
    (settings) => {
      transportSettings = settings
      return {
        async sendMail(outgoingMessage) {
          message = outgoingMessage
        },
      }
    },
  )

  await sendReminder({
    email: 'person@example.test',
    name: '<Person>',
    localDate: '2027-01-02',
    tasks: [
      {
        title: '<Write & review>',
        goalName: 'Launch <FINIT>',
        dueDate: '2027-01-02',
      },
    ],
  })

  assert.equal(transportSettings.host, 'smtp.example.test')
  assert.equal(transportSettings.auth.pass, 'smtp-password')
  assert.equal(message.from, 'no-reply@example.test')
  assert.equal(message.to, 'person@example.test')
  assert.match(message.subject, /FINIT tasks for/)
  assert.match(message.text, /Write & review/)
  assert.match(message.text, /Launch <FINIT>/)
  assert.match(message.html, /&lt;Write &amp; review&gt;/)
  assert.match(message.html, /Launch &lt;FINIT&gt;/)
  assert.match(message.html, /Due:/)
})

test('individual reminders send at each task local time without changing the daily digest', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'morning-task',
        owner: user._id,
        title: 'Morning task',
        goalId: 'goal-1',
        goalTitle: 'Finish a portfolio',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
      {
        _id: 'evening-task',
        owner: user._id,
        title: 'Evening task',
        dueDate: '2027-01-02',
        reminderTime: '18:00',
        status: 'pending',
        completedAt: null,
      },
    ],
  })

  assert.equal(
    (
      await fixtures.run({
        now: new Date('2027-01-02T03:00:00.000Z'),
      })
    ).sent,
    1,
  )
  assert.equal(fixtures.sentEmails[0].task.title, 'Morning task')
  assert.equal(fixtures.sentEmails[0].task.goalName, 'Finish a portfolio')
  assert.equal(fixtures.sentEmails[0].scheduledLocalDate, '2027-01-02')
  assert.equal(fixtures.sentEmails[0].scheduledTime, '08:30')
  assert.equal(fixtures.sentEmails[0].timezone, 'Asia/Kolkata')

  assert.equal(
    (
      await fixtures.run({
        now: new Date('2027-01-02T12:30:00.000Z'),
      })
    ).sent,
    1,
  )
  assert.deepEqual(
    fixtures.sentEmails.map(({ task }) => task.title),
    ['Morning task', 'Evening task'],
  )
})

test('daily digest and individual reminder are separate deliveries when due together', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'task',
        owner: user._id,
        title: 'Due today',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
    ],
    onDailySend: async () => {},
  })

  const result = await fixtures.run({
    reminderHour: 8,
    now: new Date('2027-01-02T03:00:00.000Z'),
  })

  assert.equal(result.sent, 2)
  assert.equal(fixtures.dailyEmails.length, 1)
  assert.equal(fixtures.dailyEmails[0].tasks.length, 1)
  assert.equal(fixtures.sentEmails.length, 1)
  assert.equal(fixtures.dailyDeliveryModel.records.size, 1)
  assert.equal(fixtures.deliveryModel.records.size, 1)
})

test('individual reminders use each user timezone with date-only task dates', async () => {
  const users = [
    {
      _id: 'india-user',
      isEmailVerified: true,
      email: 'india@example.test',
      timezone: 'Asia/Kolkata',
    },
    {
      _id: 'california-user',
      isEmailVerified: true,
      email: 'california@example.test',
      timezone: 'America/Los_Angeles',
    },
    {
      _id: 'missing-timezone-user',
      isEmailVerified: true,
      email: 'missing-zone@example.test',
    },
    {
      _id: 'invalid-timezone-user',
      isEmailVerified: true,
      email: 'invalid-zone@example.test',
      timezone: 'Invalid/Zone',
    },
    {
      _id: 'legacy-utc-user',
      isEmailVerified: true,
      email: 'legacy-utc@example.test',
      timezone: 'UTC',
    },
  ]
  const fixtures = createIndividualReminderFixtures({
    users,
    tasks: [
      {
        _id: 'india-task',
        owner: 'india-user',
        title: 'India task',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
      {
        _id: 'california-task',
        owner: 'california-user',
        title: 'California task',
        dueDate: '2027-01-01',
        reminderTime: '19:00',
        status: 'pending',
        completedAt: null,
      },
      {
        _id: 'missing-timezone-task',
        owner: 'missing-timezone-user',
        title: 'Missing timezone task',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
      {
        _id: 'invalid-timezone-task',
        owner: 'invalid-timezone-user',
        title: 'Invalid timezone task',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
      {
        _id: 'legacy-utc-task',
        owner: 'legacy-utc-user',
        title: 'Legacy UTC task',
        dueDate: '2027-01-02',
        reminderTime: '03:00',
        status: 'pending',
        completedAt: null,
      },
    ],
  })

  const result = await fixtures.run({
    now: new Date('2027-01-02T03:00:00.000Z'),
  })

  assert.equal(result.sent, 5)
  assert.deepEqual(
    fixtures.sentEmails.map(({ task, scheduledLocalDate, timezone }) => ({
      title: task.title,
      scheduledLocalDate,
      timezone,
    })),
    [
      {
        title: 'India task',
        scheduledLocalDate: '2027-01-02',
        timezone: 'Asia/Kolkata',
      },
      {
        title: 'California task',
        scheduledLocalDate: '2027-01-01',
        timezone: 'America/Los_Angeles',
      },
      {
        title: 'Missing timezone task',
        scheduledLocalDate: '2027-01-02',
        timezone: 'Asia/Kolkata',
      },
      {
        title: 'Invalid timezone task',
        scheduledLocalDate: '2027-01-02',
        timezone: 'Asia/Kolkata',
      },
      {
        title: 'Legacy UTC task',
        scheduledLocalDate: '2027-01-02',
        timezone: 'UTC',
      },
    ],
  )
})

test('a 22:30 Asia/Kolkata reminder is sent at 22:30 local time without shifting stored values', async () => {
  const user = {
    _id: 'india-user',
    isEmailVerified: true,
    email: 'india@example.test',
    timezone: 'Asia/Kolkata',
  }
  const task = {
    _id: 'india-night-task',
    owner: user._id,
    title: 'Evening task',
    dueDate: '2027-01-02',
    reminderTime: '22:30',
    status: 'pending',
    completedAt: null,
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [task],
  })

  assert.deepEqual(
    getLocalReminderTime(new Date('2027-01-02T17:00:00.000Z'), user.timezone),
    { localDate: '2027-01-02', hour: 22, minute: '22:30' },
  )
  const result = await fixtures.run({
    now: new Date('2027-01-02T17:00:00.000Z'),
  })

  assert.equal(result.sent, 1)
  assert.equal(fixtures.sentEmails[0].scheduledLocalDate, task.dueDate)
  assert.equal(fixtures.sentEmails[0].scheduledTime, task.reminderTime)
  assert.equal(fixtures.sentEmails[0].timezone, user.timezone)
  assert.equal(task.dueDate, '2027-01-02')
  assert.equal(task.reminderTime, '22:30')
  assert.equal(fixtures.deliveryModel.records.size, 1)
})

test('completed, deleted, overdue, future, disabled, and other-user tasks are excluded', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const validTask = {
    _id: 'pending-task',
    owner: user._id,
    title: 'Still pending',
    dueDate: '2027-01-02',
    reminderTime: '08:30',
    status: 'pending',
    completedAt: null,
  }
  const fixtures = createIndividualReminderFixtures({
    users: [
      user,
      {
        _id: 'unverified-user',
        isEmailVerified: false,
        email: 'unverified@example.test',
        timezone: 'Asia/Kolkata',
      },
    ],
    tasks: [
      validTask,
      { ...validTask, _id: 'completed', title: 'Completed', status: 'completed' },
      {
        ...validTask,
        _id: 'inconsistent-completion',
        title: 'Completion timestamp',
        completedAt: new Date('2027-01-01T00:00:00.000Z'),
      },
      { ...validTask, _id: 'overdue', title: 'Overdue', dueDate: '2027-01-01' },
      { ...validTask, _id: 'future', title: 'Future', dueDate: '2027-01-03' },
      { ...validTask, _id: 'disabled', title: 'Disabled', reminderTime: null },
      { ...validTask, _id: 'other-owner', owner: 'other-user' },
      {
        ...validTask,
        _id: 'unverified-task',
        title: 'Unverified owner',
        owner: 'unverified-user',
      },
    ],
  })
  await fixtures.deliveryModel.create({
    userId: user._id,
    taskId: 'deleted-task',
    scheduledLocalDate: '2027-01-02',
    scheduledTime: '08:30',
    status: 'failed',
    attempts: 1,
    nextAttemptAt: new Date('2027-01-02T03:00:00.000Z'),
  })

  const result = await fixtures.run({
    now: new Date('2027-01-02T03:00:00.000Z'),
  })

  assert.equal(result.sent, 1)
  assert.deepEqual(
    fixtures.sentEmails.map(({ task }) => task.title),
    ['Still pending'],
  )
})

test('an already-passed individual reminder is not caught up', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'task',
        owner: user._id,
        title: 'Past time',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
    ],
  })

  const result = await fixtures.run({
    now: new Date('2027-01-02T03:31:00.000Z'),
  })

  assert.equal(result.sent, 0)
  assert.equal(fixtures.sentEmails.length, 0)
  assert.equal(fixtures.deliveryModel.records.size, 0)
})

test('changing a reminder time invalidates its previous scheduled occurrence', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'task',
        owner: user._id,
        title: 'Rescheduled reminder',
        dueDate: '2027-01-02',
        reminderTime: '18:30',
        status: 'pending',
        completedAt: null,
      },
    ],
  })
  await fixtures.deliveryModel.create({
    userId: user._id,
    taskId: 'task',
    scheduledLocalDate: '2027-01-02',
    scheduledTime: '17:30',
    status: 'failed',
    attempts: 1,
    nextAttemptAt: new Date('2027-01-02T12:00:00.000Z'),
  })

  assert.equal(
    (
      await fixtures.run({
        now: new Date('2027-01-02T12:00:00.000Z'),
      })
    ).sent,
    0,
  )
  assert.equal(
    (
      await fixtures.run({
        now: new Date('2027-01-02T13:00:00.000Z'),
      })
    ).sent,
    1,
  )
  assert.equal(fixtures.sentEmails.length, 1)
  assert.equal(fixtures.sentEmails[0].scheduledTime, '18:30')
})

test('individual reminder delivery failures retry with backoff on the same local date', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const task = {
    _id: 'task',
    owner: user._id,
    title: 'Retry me',
    dueDate: '2027-01-02',
    reminderTime: '08:30',
    status: 'pending',
    completedAt: null,
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [task],
    onSend(_email, model) {
      if (model.records.get('user-1:task:2027-01-02:08:30').attempts === 1) {
        const error = new Error('must not be stored')
        error.code = 'EAUTH'
        throw error
      }
    },
  })

  const firstRun = await fixtures.run({
    now: new Date('2027-01-02T03:00:00.000Z'),
  })
  assert.equal(firstRun.failed, 1)
  const delivery = fixtures.deliveryModel.records.get(
    'user-1:task:2027-01-02:08:30',
  )
  assert.equal(delivery.status, 'failed')
  assert.equal(delivery.attempts, 1)
  assert.equal(delivery.lastErrorCode, 'EAUTH')
  assert.equal(
    delivery.nextAttemptAt.getTime(),
    new Date('2027-01-02T03:05:00.000Z').getTime(),
  )

  const retry = await fixtures.run({
    now: new Date('2027-01-02T03:05:00.000Z'),
  })
  assert.equal(retry.sent, 1)
  assert.equal(delivery.status, 'sent')
  assert.equal(delivery.attempts, 2)
})

test('individual retries stop after five attempts and never catch up on a later date', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  let attempts = 0
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'task',
        owner: user._id,
        title: 'Bounded retries',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
    ],
    onSend() {
      attempts += 1
      const error = new Error('SMTP unavailable')
      error.code = 'ECONNECTION'
      throw error
    },
  })
  let now = new Date('2027-01-02T03:00:00.000Z')
  for (const delayMinutes of [0, 5, 10, 20, 40]) {
    if (delayMinutes > 0) {
      now = new Date(now.getTime() + delayMinutes * 60_000)
    }
    await fixtures.run({ now })
  }

  const delivery = fixtures.deliveryModel.records.get(
    'user-1:task:2027-01-02:08:30',
  )
  assert.equal(attempts, 5)
  assert.equal(delivery.status, 'failed')
  assert.equal(delivery.attempts, 5)
  assert.equal(
    (await fixtures.run({ now: new Date('2027-01-02T05:00:00.000Z') })).failed,
    0,
  )
  assert.equal(
    (await fixtures.run({ now: new Date('2027-01-03T03:00:00.000Z') })).sent,
    0,
  )
  assert.equal(attempts, 5)
})

test('individual reminder claims prevent duplicate and concurrent sends', async () => {
  const user = {
    _id: 'user-1',
    isEmailVerified: true,
    email: 'person@example.test',
    timezone: 'Asia/Kolkata',
  }
  const fixtures = createIndividualReminderFixtures({
    users: [user],
    tasks: [
      {
        _id: 'task',
        owner: user._id,
        title: 'Once only',
        dueDate: '2027-01-02',
        reminderTime: '08:30',
        status: 'pending',
        completedAt: null,
      },
    ],
    onSend(_email, model) {
      assert.equal(
        model.records.get('user-1:task:2027-01-02:08:30').status,
        'processing',
      )
    },
  })
  const now = new Date('2027-01-02T03:00:00.000Z')

  const concurrent = await Promise.all([
    fixtures.run({ now }),
    fixtures.run({ now }),
  ])
  assert.equal(concurrent.reduce((sum, result) => sum + result.sent, 0), 1)
  assert.equal(fixtures.sentEmails.length, 1)
  assert.equal(
    fixtures.deliveryModel.records.get('user-1:task:2027-01-02:08:30').status,
    'sent',
  )
  assert.equal(
    (
      await fixtures.run({
        now: new Date(now.getTime() + 60_000),
      })
    ).sent,
    0,
  )
  assert.equal(fixtures.sentEmails.length, 1)
})

test('individual reminder mailer sends branded task, goal, time, and due date details', async () => {
  let transportSettings
  let message
  const sendReminder = createIndividualTaskReminderMailer(
    {
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: 'smtp-user',
      pass: 'smtp-password',
      from: 'no-reply@example.test',
    },
    (settings) => {
      transportSettings = settings
      return {
        async sendMail(outgoingMessage) {
          message = outgoingMessage
        },
      }
    },
  )

  await sendReminder({
    email: 'person@example.test',
    name: '<Person>',
    task: {
      title: '<Write & review>',
      goalName: 'Launch <FINIT>',
    },
    scheduledLocalDate: '2027-01-02',
    scheduledTime: '22:30',
    timezone: 'Asia/Kolkata',
  })

  assert.equal(transportSettings.host, 'smtp.example.test')
  assert.equal(transportSettings.auth.pass, 'smtp-password')
  assert.equal(message.from, 'no-reply@example.test')
  assert.equal(message.to, 'person@example.test')
  assert.equal(message.subject, 'Your FINIT task reminder')
  assert.match(message.text, /Write & review/)
  assert.match(message.text, /Launch <FINIT>/)
  assert.match(message.text, /22:30 Asia\/Kolkata/)
  assert.match(message.html, /&lt;Write &amp; review&gt;/)
  assert.match(message.html, /Launch &lt;FINIT&gt;/)
  assert.match(message.html, /22:30 Asia\/Kolkata/)
  assert.match(message.html, /Due:/)
})

test('individual delivery tracking has a unique user task occurrence index', () => {
  assert.ok(
    IndividualTaskReminderDelivery.schema.indexes().some(
      ([keys, options]) =>
        keys.userId === 1 &&
        keys.taskId === 1 &&
        keys.scheduledLocalDate === 1 &&
        keys.scheduledTime === 1 &&
        options.unique === true,
    ),
  )
})

test('delivery tracking has a unique user and local-date index', () => {
  assert.ok(
    TaskReminderDelivery.schema.indexes().some(
      ([keys, options]) =>
        keys.userId === 1 &&
        keys.localDate === 1 &&
        options.unique === true,
    ),
  )
})

test('scheduler does not start in tests and missing SMTP disables reminders', () => {
  let scheduled = 0
  let warnings = 0
  const cronModule = {
    schedule() {
      scheduled += 1
      return { stop() {} }
    },
  }
  const testScheduler = createTaskReminderScheduler({
    cronModule,
    isTesting: () => true,
  })
  assert.equal(
    testScheduler({ smtp: {}, taskReminderHour: 8 }),
    null,
  )
  assert.equal(scheduled, 0)

  const unconfiguredScheduler = createTaskReminderScheduler({
    cronModule,
    isTesting: () => false,
    logWarning() {
      warnings += 1
    },
  })
  assert.equal(
    unconfiguredScheduler({ smtp: null, taskReminderHour: 8 }),
    null,
  )
  assert.equal(scheduled, 0)
  assert.equal(warnings, 1)
})

test('the default scheduler guard prevents node-cron jobs in the test runner', () => {
  let scheduled = 0
  const scheduler = createTaskReminderScheduler({
    cronModule: {
      schedule() {
        scheduled += 1
        return { stop() {} }
      },
    },
    createMailer: () => async () => {},
    createIndividualMailer: () => async () => {},
    createRunner: () => async () => ({ sent: 0 }),
  })

  assert.equal(
    scheduler({ smtp: { host: 'smtp.example.test' }, taskReminderHour: 8 }),
    null,
  )
  assert.equal(scheduled, 0)
})

test('scheduler registers a single UTC minute job for local-time evaluation', () => {
  let scheduled = 0
  const job = { stop() {} }
  const scheduler = createTaskReminderScheduler({
    cronModule: {
      schedule(expression, callback, options) {
        scheduled += 1
        assert.equal(expression, '* * * * *')
        assert.equal(typeof callback, 'function')
        assert.deepEqual(options, { timezone: 'UTC' })
        return job
      },
    },
    createMailer: () => async () => {},
    createIndividualMailer: () => async () => {},
    createRunner: () => async () => ({ sent: 0 }),
    isTesting: () => false,
  })
  const config = {
    smtp: { host: 'smtp.example.test' },
    taskReminderHour: 8,
  }

  assert.equal(scheduler(config), job)
  assert.equal(scheduler(config), job)
  assert.equal(scheduled, 1)
})
