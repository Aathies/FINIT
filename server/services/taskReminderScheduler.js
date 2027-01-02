import cron from 'node-cron'
import {
  createIndividualTaskReminderMailer,
  createTaskReminderMailer,
} from './taskReminderMailer.js'
import { createTaskReminderRunner } from './taskReminderRunner.js'

function isTestRuntime() {
  return (
    process.env.NODE_ENV === 'test' ||
    Object.hasOwn(process.env, 'NODE_TEST_CONTEXT')
  )
}

function safeSchedulerErrorCode(error) {
  return typeof error?.code === 'string' &&
    /^[A-Z0-9_-]{1,64}$/i.test(error.code)
    ? error.code
    : 'REMINDER_SCHEDULER_FAILED'
}

export function createTaskReminderScheduler({
  cronModule = cron,
  createMailer = createTaskReminderMailer,
  createIndividualMailer = createIndividualTaskReminderMailer,
  createRunner = createTaskReminderRunner,
  isTesting = isTestRuntime,
  logWarning = (...args) => console.warn(...args),
  logError = (...args) => console.error(...args),
} = {}) {
  let scheduledJob

  return function startTaskReminderScheduler(config) {
    if (isTesting()) {
      return null
    }
    if (scheduledJob) {
      return scheduledJob
    }
    if (!config.smtp) {
      logWarning('Task reminders are disabled because SMTP is not configured.')
      return null
    }

    const sendReminderEmail = createMailer(config.smtp)
    const sendIndividualReminderEmail = createIndividualMailer(config.smtp)
    const runTaskReminders = createRunner({
      sendReminderEmail,
      sendIndividualReminderEmail,
      logError,
    })

    try {
      scheduledJob = cronModule.schedule(
        '* * * * *',
        () => {
          void runTaskReminders({ reminderHour: config.taskReminderHour }).catch(
            (error) => {
              logError('Task reminder scheduler run failed.', {
                errorCode: safeSchedulerErrorCode(error),
              })
            },
          )
        },
        { timezone: 'UTC' },
      )
    } catch (error) {
      logError('Task reminder scheduler could not start.', {
        errorCode: safeSchedulerErrorCode(error),
      })
      return null
    }

    return scheduledJob
  }
}

export const startTaskReminderScheduler = createTaskReminderScheduler()
