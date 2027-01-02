import Goal from '../models/Goal.js'
import IndividualTaskReminderDelivery from '../models/IndividualTaskReminderDelivery.js'
import Task from '../models/Task.js'
import TaskReminderDelivery from '../models/TaskReminderDelivery.js'
import User from '../models/User.js'
import { DEFAULT_TIMEZONE, getEffectiveTimezone } from '../utils/timezone.js'

export const TASK_REMINDER_FALLBACK_TIMEZONE = DEFAULT_TIMEZONE
export const TASK_REMINDER_LEASE_MS = 5 * 60 * 1000
export const TASK_REMINDER_RETRY_BASE_MS = 5 * 60 * 1000
export const TASK_REMINDER_RETRY_MAX_MS = 60 * 60 * 1000
export const INDIVIDUAL_REMINDER_MAX_ATTEMPTS = 5

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SAFE_MAIL_ERROR_CODES = new Set([
  'EAUTH',
  'ECONNECTION',
  'ECONNREFUSED',
  'EDNS',
  'EENVELOPE',
  'EMESSAGE',
  'EPIPE',
  'ESOCKET',
  'ETIMEDOUT',
  'ETLS',
])

function getTimeParts(date, timezone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  )
  return {
    localDate: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: `${parts.hour}:${parts.minute}`,
  }
}

export function getLocalReminderTime(date, timezone) {
  return getTimeParts(date, getEffectiveTimezone(timezone))
}

function isValidEmail(value) {
  return (
    typeof value === 'string' &&
    value.length <= 254 &&
    EMAIL_PATTERN.test(value.trim())
  )
}

function safeMailErrorCode(error) {
  return SAFE_MAIL_ERROR_CODES.has(error?.code)
    ? error.code
    : 'SMTP_SEND_FAILED'
}

function retryDelayMs(attempts) {
  return Math.min(
    TASK_REMINDER_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1),
    TASK_REMINDER_RETRY_MAX_MS,
  )
}

async function claimDelivery(DeliveryModel, userId, localDate, now) {
  const leaseExpiresAt = new Date(now.getTime() + TASK_REMINDER_LEASE_MS)
  const existingClaim = await DeliveryModel.findOneAndUpdate(
    {
      userId,
      localDate,
      $or: [
        { status: 'failed', nextAttemptAt: { $lte: now } },
        { status: 'processing', leaseExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: 'processing',
        leaseExpiresAt,
        nextAttemptAt: null,
        lastErrorCode: null,
      },
      $inc: { attempts: 1 },
    },
    { new: true },
  ).lean()

  if (existingClaim) {
    return existingClaim
  }

  try {
    return await DeliveryModel.create({
      userId,
      localDate,
      status: 'processing',
      attempts: 1,
      leaseExpiresAt,
    })
  } catch (error) {
    if (error?.code === 11000) {
      return null
    }
    throw error
  }
}

async function markDeliveryFailed(
  DeliveryModel,
  delivery,
  error,
  now,
) {
  await DeliveryModel.updateOne(
    { _id: delivery._id, status: 'processing' },
    {
      $set: {
        status: 'failed',
        lastErrorCode: safeMailErrorCode(error),
        nextAttemptAt: new Date(
          now.getTime() + retryDelayMs(delivery.attempts),
        ),
      },
      $unset: { leaseExpiresAt: 1 },
    },
  )
}

function individualDeliveryKey(taskId, localDate, reminderTime) {
  return `${String(taskId)}:${localDate}:${reminderTime}`
}

async function claimIndividualDelivery(
  DeliveryModel,
  userId,
  taskId,
  localDate,
  reminderTime,
  now,
) {
  const leaseExpiresAt = new Date(now.getTime() + TASK_REMINDER_LEASE_MS)
  const retryable = {
    attempts: { $lt: INDIVIDUAL_REMINDER_MAX_ATTEMPTS },
    $or: [
      { status: 'failed', nextAttemptAt: { $lte: now } },
      { status: 'processing', leaseExpiresAt: { $lte: now } },
    ],
  }
  const existingClaim = await DeliveryModel.findOneAndUpdate(
    {
      userId,
      taskId,
      scheduledLocalDate: localDate,
      scheduledTime: reminderTime,
      ...retryable,
    },
    {
      $set: {
        status: 'processing',
        leaseExpiresAt,
        nextAttemptAt: null,
        lastErrorCode: null,
      },
      $inc: { attempts: 1 },
    },
    { new: true },
  ).lean()

  if (existingClaim) {
    return existingClaim
  }

  try {
    return await DeliveryModel.create({
      userId,
      taskId,
      scheduledLocalDate: localDate,
      scheduledTime: reminderTime,
      status: 'processing',
      attempts: 1,
      leaseExpiresAt,
    })
  } catch (error) {
    if (error?.code === 11000) {
      return null
    }
    throw error
  }
}

async function cancelIndividualDelivery(DeliveryModel, delivery) {
  await DeliveryModel.updateOne(
    { _id: delivery._id, status: 'processing' },
    {
      $set: { status: 'cancelled' },
      $unset: { leaseExpiresAt: 1, nextAttemptAt: 1 },
    },
  )
}

async function sendIndividualReminders({
  user,
  localDate,
  localTime,
  currentTime,
  TaskModel,
  GoalModel,
  DeliveryModel,
  sendReminderEmail,
  logError,
  summary,
}) {
  const tasks = await TaskModel.find({
    owner: user._id,
    status: 'pending',
    completedAt: null,
    dueDate: localDate,
    reminderTime: { $type: 'string', $ne: '' },
  })
    .select('_id title dueDate reminderTime goalId')
    .sort({ dueDate: 1, createdAt: 1, _id: 1 })
    .lean()
  const retryableDeliveries = await DeliveryModel.find({
    userId: user._id,
    scheduledLocalDate: localDate,
    status: { $in: ['failed', 'processing'] },
    attempts: { $lt: INDIVIDUAL_REMINDER_MAX_ATTEMPTS },
    $or: [
      { status: 'failed', nextAttemptAt: { $lte: currentTime } },
      { status: 'processing', leaseExpiresAt: { $lte: currentTime } },
    ],
  })
    .select('taskId scheduledLocalDate scheduledTime')
    .lean()
  const retryableKeys = new Set(
    retryableDeliveries.map((delivery) =>
      individualDeliveryKey(
        delivery.taskId,
        delivery.scheduledLocalDate,
        delivery.scheduledTime,
      ),
    ),
  )

  for (const task of tasks) {
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(task.reminderTime || '')) {
      continue
    }
    const deliveryKey = individualDeliveryKey(
      task._id,
      task.dueDate,
      task.reminderTime,
    )
    if (task.reminderTime !== localTime && !retryableKeys.has(deliveryKey)) {
      continue
    }

    const delivery = await claimIndividualDelivery(
      DeliveryModel,
      user._id,
      task._id,
      task.dueDate,
      task.reminderTime,
      currentTime,
    )
    if (!delivery) {
      continue
    }

    try {
      const currentTask = await TaskModel.findOne({
        _id: task._id,
        owner: user._id,
        status: 'pending',
        completedAt: null,
        dueDate: task.dueDate,
        reminderTime: task.reminderTime,
      })
        .select('_id title dueDate reminderTime goalId')
        .lean()
      if (!currentTask) {
        await cancelIndividualDelivery(DeliveryModel, delivery)
        summary.skipped += 1
        continue
      }

      let goalName = 'Personal task'
      if (currentTask.goalId) {
        const [goal] = await GoalModel.find({
          _id: currentTask.goalId,
          owner: user._id,
        })
          .select('_id title')
          .lean()
        if (goal?.title) {
          goalName = goal.title
        }
      }

      await sendReminderEmail({
        email: user.email.trim(),
        name: user.name,
        task: {
          title: currentTask.title,
          dueDate: currentTask.dueDate,
          goalName,
        },
        scheduledLocalDate: currentTask.dueDate,
        scheduledTime: currentTask.reminderTime,
        timezone: getEffectiveTimezone(user.timezone),
      })
    } catch (error) {
      await markDeliveryFailed(DeliveryModel, delivery, error, currentTime)
      summary.failed += 1
      logError('Individual task reminder email delivery failed.', {
        errorCode: safeMailErrorCode(error),
      })
      continue
    }

    try {
      const updateResult = await DeliveryModel.updateOne(
        { _id: delivery._id, status: 'processing' },
        {
          $set: { status: 'sent', sentAt: currentTime },
          $unset: {
            leaseExpiresAt: 1,
            nextAttemptAt: 1,
            lastErrorCode: 1,
          },
        },
      )
      if (updateResult.matchedCount !== 1) {
        throw new Error('Individual reminder delivery claim was lost.')
      }
      summary.sent += 1
    } catch {
      summary.failed += 1
      logError(
        'Individual task reminder sent but delivery tracking could not be updated.',
        { errorCode: 'DELIVERY_TRACKING_UPDATE_FAILED' },
      )
    }
  }
}

export function createTaskReminderRunner({
  UserModel = User,
  TaskModel = Task,
  GoalModel = Goal,
  DeliveryModel = TaskReminderDelivery,
  IndividualDeliveryModel = IndividualTaskReminderDelivery,
  sendReminderEmail,
  sendIndividualReminderEmail,
  logError = (...args) => console.error(...args),
} = {}) {
  return async function runTaskReminders({
    reminderHour = 8,
    now = new Date(),
  } = {}) {
    if (!Number.isInteger(reminderHour) || reminderHour < 0 || reminderHour > 23) {
      throw new RangeError('Reminder hour must be an integer between 0 and 23.')
    }
    const hasDailyMailer = typeof sendReminderEmail === 'function'
    const hasIndividualMailer = typeof sendIndividualReminderEmail === 'function'
    if (!hasDailyMailer && !hasIndividualMailer) {
      return { disabled: true, sent: 0, failed: 0, skipped: 0 }
    }

    const currentTime = now instanceof Date ? now : new Date(now)
    const users = await UserModel.find({ isEmailVerified: true })
      .select('_id name email timezone')
      .lean()
    const summary = { disabled: false, sent: 0, failed: 0, skipped: 0 }

    for (const user of users) {
      if (user.isEmailVerified === false || !isValidEmail(user.email)) {
        summary.skipped += 1
        continue
      }

      const { localDate, hour, minute } = getLocalReminderTime(
        currentTime,
        user.timezone,
      )
      if (hasDailyMailer) {
        if (hour < reminderHour) {
          summary.skipped += 1
        } else {
          try {
            const tasks = await TaskModel.find({
              owner: user._id,
              status: 'pending',
              completedAt: null,
              dueDate: localDate,
            })
              .select('_id title dueDate goalId')
              .sort({ dueDate: 1, createdAt: 1, _id: 1 })
              .lean()

            if (tasks.length > 0) {
              const goalIds = [
                ...new Set(
                  tasks
                    .map((task) => task.goalId)
                    .filter(Boolean)
                    .map(String),
                ),
              ]
              const goals = goalIds.length
                ? await GoalModel.find({
                    owner: user._id,
                    _id: { $in: goalIds },
                  })
                    .select('_id title')
                    .lean()
                : []
              const goalNames = new Map(
                goals.map((goal) => [String(goal._id), goal.title]),
              )
              const emailTasks = tasks.map((task) => ({
                title: task.title,
                dueDate: task.dueDate,
                goalName: task.goalId
                  ? goalNames.get(String(task.goalId)) || 'Personal task'
                  : 'Personal task',
              }))
              const delivery = await claimDelivery(
                DeliveryModel,
                user._id,
                localDate,
                currentTime,
              )
              if (!delivery) {
                summary.skipped += 1
              } else {
                let emailSent = false
                try {
                  await sendReminderEmail({
                    email: user.email.trim(),
                    name: user.name,
                    timezone:
                      getEffectiveTimezone(user.timezone),
                    localDate,
                    tasks: emailTasks,
                  })
                  emailSent = true
                } catch (error) {
                  await markDeliveryFailed(
                    DeliveryModel,
                    delivery,
                    error,
                    currentTime,
                  )
                  summary.failed += 1
                  logError('Task reminder email delivery failed.', {
                    errorCode: safeMailErrorCode(error),
                  })
                }

                if (emailSent) {
                  try {
                    const updateResult = await DeliveryModel.updateOne(
                      { _id: delivery._id, status: 'processing' },
                      {
                        $set: { status: 'sent', sentAt: currentTime },
                        $unset: {
                          leaseExpiresAt: 1,
                          nextAttemptAt: 1,
                          lastErrorCode: 1,
                        },
                      },
                    )
                    if (updateResult.matchedCount !== 1) {
                      throw new Error('Reminder delivery claim was lost.')
                    }
                    summary.sent += 1
                  } catch {
                    summary.failed += 1
                    logError(
                      'Task reminder sent but delivery tracking could not be updated.',
                      { errorCode: 'DELIVERY_TRACKING_UPDATE_FAILED' },
                    )
                  }
                }
              }
            }
          } catch (error) {
            summary.failed += 1
            logError('Task reminder could not be processed.', {
              errorCode: safeMailErrorCode(error),
            })
          }
        }
      }

      if (hasIndividualMailer) {
        try {
          await sendIndividualReminders({
            user,
            localDate,
            localTime: minute,
            currentTime,
            TaskModel,
            GoalModel,
            DeliveryModel: IndividualDeliveryModel,
            sendReminderEmail: sendIndividualReminderEmail,
            logError,
            summary,
          })
        } catch (error) {
          summary.failed += 1
          logError('Individual task reminders could not be processed.', {
            errorCode: safeMailErrorCode(error),
          })
        }
      }
    }

    return summary
  }
}
