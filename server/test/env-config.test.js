import assert from 'node:assert/strict'
import test from 'node:test'
import { readServerConfig } from '../config/env.js'

const baseEnvironment = {
  MONGODB_URI: 'mongodb://localhost/finit',
  JWT_SECRET: 'environment-config-test-secret-at-least-32-bytes',
}

const smtpEnvironment = {
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '465',
  SMTP_SECURE: 'true',
  SMTP_USER: 'finit@example.test',
  SMTP_PASS: 'smtp-test-password',
  SMTP_FROM: 'no-reply@example.test',
}

test('SMTP is optional and can be configured through environment variables', () => {
  assert.equal(readServerConfig(baseEnvironment).smtp, null)
  assert.equal(readServerConfig(baseEnvironment).taskReminderHour, 8)

  assert.deepEqual(
    readServerConfig({
      ...baseEnvironment,
      ...smtpEnvironment,
      TASK_REMINDER_HOUR: '17',
    }).smtp,
    {
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      user: 'finit@example.test',
      pass: 'smtp-test-password',
      from: 'no-reply@example.test',
    },
  )
  assert.equal(
    readServerConfig({
      ...baseEnvironment,
      TASK_REMINDER_HOUR: '17',
    }).taskReminderHour,
    17,
  )
})

test('partially configured SMTP fails validation without exposing values', () => {
  assert.throws(
    () =>
      readServerConfig({
        ...baseEnvironment,
        SMTP_HOST: smtpEnvironment.SMTP_HOST,
      }),
    /SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM must be set/,
  )
})

test('task reminder hour defaults to 8 and rejects values outside the clock range', () => {
  for (const value of ['-1', '24', '1.5', 'morning']) {
    assert.throws(
      () =>
        readServerConfig({
          ...baseEnvironment,
          TASK_REMINDER_HOUR: value,
        }),
      /TASK_REMINDER_HOUR must be an integer between 0 and 23/,
    )
  }
})

test('SMTP rejects invalid port or secure values during startup config parsing', () => {
  assert.throws(
    () =>
      readServerConfig({
        ...baseEnvironment,
        ...smtpEnvironment,
        SMTP_PORT: 'not-a-port',
      }),
    /SMTP_PORT must be an integer/,
  )
  assert.throws(
    () =>
      readServerConfig({
        ...baseEnvironment,
        ...smtpEnvironment,
        SMTP_SECURE: 'sometimes',
      }),
    /SMTP_SECURE must be true or false/,
  )
})
