import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import EmailVerificationChallenge from '../models/EmailVerificationChallenge.js'
import User from '../models/User.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { createAuthRouter } from '../routes/auth.js'
import { createEmailVerificationMailer } from '../services/emailVerificationMailer.js'

function createHarness({
  smtp = null,
  hasVerificationMailer = true,
} = {}) {
  const accounts = new Map()
  const challenges = new Map()
  const sentMessages = []
  let currentTime = new Date('2027-01-02T00:00:00.000Z')
  const originalUserMethods = {
    create: User.create,
    findById: User.findById,
    findByIdAndUpdate: User.findByIdAndUpdate,
    findOne: User.findOne,
  }
  const originalChallengeMethods = {
    create: EmailVerificationChallenge.create,
    findOne: EmailVerificationChallenge.findOne,
    findOneAndDelete: EmailVerificationChallenge.findOneAndDelete,
    findOneAndUpdate: EmailVerificationChallenge.findOneAndUpdate,
  }

  User.create = async ({ name, email, passwordHash }) => {
    const user = {
      _id: new mongoose.Types.ObjectId(),
      name,
      email,
      timezone: 'UTC',
      passwordHash,
      isEmailVerified: false,
      sessionVersion: 0,
    }
    accounts.set(String(user._id), user)
    return user
  }
  User.findOne = (filter) => ({
    select() {
      return Promise.resolve(
        [...accounts.values()].find((user) => user.email === filter.email) || null,
      )
    },
  })
  User.findById = (id) => ({
    select() {
      return {
        async lean() {
          const user = accounts.get(String(id))
          return user
            ? {
                _id: user._id,
                name: user.name,
                email: user.email,
                timezone: user.timezone,
                sessionVersion: user.sessionVersion,
                isEmailVerified: user.isEmailVerified,
              }
            : null
        },
      }
    },
  })
  User.findByIdAndUpdate = async (id, update) => {
    const user = accounts.get(String(id))
    if (!user) {
      return null
    }
    Object.assign(user, update.$set)
    return user
  }

  EmailVerificationChallenge.findOne = (filter) => ({
    select() {
      return Promise.resolve(
        challenges.get(String(filter.userId))
          ? { _id: challenges.get(String(filter.userId))._id }
          : null,
      )
    },
  })
  EmailVerificationChallenge.create = async (fields) => {
    const userId = String(fields.userId)
    if (challenges.has(userId)) {
      const error = new Error('Duplicate challenge.')
      error.code = 11000
      throw error
    }
    const challenge = {
      ...fields,
      _id: new mongoose.Types.ObjectId(),
    }
    challenges.set(userId, challenge)
    return challenge
  }
  EmailVerificationChallenge.findOneAndUpdate = async (
    filter,
    update,
  ) => {
    const challenge = [...challenges.values()].find(
      (candidate) => String(candidate._id) === String(filter._id),
    )
    if (!challenge) {
      return null
    }
    const canResend = filter.$or.some((condition) => {
      const resendLimit = condition.resendAvailableAt
      return resendLimit?.$exists
        ? !challenge.resendAvailableAt
        : challenge.resendAvailableAt <= resendLimit.$lte
    })
    if (!canResend) {
      return null
    }
    Object.assign(challenge, update.$set)
    return challenge
  }
  EmailVerificationChallenge.findOneAndDelete = async (filter) => {
    const match = [...challenges.entries()].find(
      ([, challenge]) =>
        challenge.tokenHash === filter.tokenHash &&
        challenge.expiresAt > filter.expiresAt.$gt,
    )
    if (!match) {
      return null
    }
    challenges.delete(match[0])
    return match[1]
  }

  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use(
    '/api/auth',
    createAuthRouter(
      {
        clientOrigin: 'http://localhost:5173',
        jwtSecret: 'email-verification-test-secret-with-at-least-32-bytes',
        nodeEnv: 'test',
        smtp,
      },
      {
        passwordHashRounds: 4,
        now: () => currentTime,
        sendVerificationEmail: hasVerificationMailer
          ? async (message) => {
              sentMessages.push(message)
            }
          : undefined,
        logVerificationMailError() {},
      },
    ),
  )
  app.use(errorHandler)

  const server = app.listen(0, '127.0.0.1')
  const ready = once(server, 'listening')

  function baseUrl() {
    return `http://127.0.0.1:${server.address().port}/api/auth`
  }

  async function getCsrf() {
    const response = await fetch(`${baseUrl()}/csrf`)
    const body = await response.json()
    return {
      token: body.csrfToken,
      cookie: (response.headers.get('set-cookie') || '').split(';', 1)[0],
    }
  }

  async function signup(csrf) {
    const response = await fetch(`${baseUrl()}/signup`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: csrf.cookie,
        origin: 'http://localhost:5173',
        'x-csrf-token': csrf.token,
      },
      body: JSON.stringify({
        name: 'Test User',
        email: 'verify@example.test',
        password: 'Verification-test-password',
      }),
    })
    const body = await response.json()
    const sessionCookie = (response.headers.get('set-cookie') || '').split(';', 1)[0]
    return { body, response, sessionCookie }
  }

  function mutationHeaders(csrf, sessionCookie = '') {
    return {
      'content-type': 'application/json',
      cookie: [csrf.cookie, sessionCookie].filter(Boolean).join('; '),
      origin: 'http://localhost:5173',
      'x-csrf-token': csrf.token,
    }
  }

  async function resend(csrf, sessionCookie) {
    return fetch(`${baseUrl()}/verification/resend`, {
      method: 'POST',
      headers: mutationHeaders(csrf, sessionCookie),
      body: JSON.stringify({}),
    })
  }

  async function verify(csrf, token) {
    return fetch(`${baseUrl()}/verify-email`, {
      method: 'POST',
      headers: mutationHeaders(csrf),
      body: JSON.stringify({ token }),
    })
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve))
    Object.assign(User, originalUserMethods)
    Object.assign(EmailVerificationChallenge, originalChallengeMethods)
  }

  return {
    accounts,
    challenges,
    close,
    getCsrf,
    mutationHeaders,
    ready,
    resend,
    sentMessages,
    setNow(value) {
      currentTime = value
    },
    signup,
    status(csrf, sessionCookie) {
      return fetch(`${baseUrl()}/verification/status`, {
        headers: {
          cookie: sessionCookie,
          origin: 'http://localhost:5173',
        },
      })
    },
    verify,
  }
}

async function waitForMessages(sentMessages, count) {
  for (let attempt = 0; attempt < 20 && sentMessages.length < count; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.equal(sentMessages.length, count)
}

async function withHarness(options, callback) {
  const harness = createHarness(options)
  await harness.ready
  try {
    await callback(harness)
  } finally {
    await harness.close()
  }
}

function tokenFromMessage(message) {
  return new URL(message.verificationUrl).searchParams.get('token')
}

test('signup token round-trips through its URL and is stored only as an expiring hash', async () => {
  await withHarness({}, async (harness) => {
    const csrf = await harness.getCsrf()
    const { body, response, sessionCookie } = await harness.signup(csrf)
    await waitForMessages(harness.sentMessages, 1)

    assert.equal(response.status, 201)
    assert.equal(body.user.isEmailVerified, false)
    const token = tokenFromMessage(harness.sentMessages[0])
    const challenge = [...harness.challenges.values()][0]
    assert.match(token, /^[A-Za-z0-9_-]{43}$/)
    assert.equal(
      challenge.tokenHash,
      createHash('sha256').update(token).digest('hex'),
    )
    assert.equal('token' in challenge, false)
    assert.equal(
      challenge.expiresAt.getTime(),
      new Date('2027-01-03T00:00:00.000Z').getTime(),
    )

    const statusResponse = await harness.status(csrf, sessionCookie)
    assert.equal(statusResponse.status, 200)
    assert.equal((await statusResponse.json()).isEmailVerified, false)
  })
})

test('URL-decoded verification token succeeds once and rejects reuse generically', async () => {
  await withHarness({}, async (harness) => {
    const csrf = await harness.getCsrf()
    const { sessionCookie } = await harness.signup(csrf)
    await waitForMessages(harness.sentMessages, 1)
    const token = tokenFromMessage(harness.sentMessages[0])

    const response = await harness.verify(csrf, token)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).isEmailVerified, true)
    assert.equal(
      harness.accounts.get([...harness.accounts.keys()][0]).isEmailVerified,
      true,
    )

    const reusedResponse = await harness.verify(csrf, token)
    assert.equal(reusedResponse.status, 400)
    const reusedBody = await reusedResponse.json()
    assert.equal(reusedBody.code, 'INVALID_EMAIL_VERIFICATION_TOKEN')
    assert.match(reusedBody.message, /invalid, expired, or already used/)

    const statusResponse = await harness.status(csrf, sessionCookie)
    assert.equal((await statusResponse.json()).isEmailVerified, true)
  })
})

test('unknown, malformed, and expired tokens return the same safe verification error', async () => {
  await withHarness({}, async (harness) => {
    const csrf = await harness.getCsrf()
    await harness.signup(csrf)
    await waitForMessages(harness.sentMessages, 1)
    const token = tokenFromMessage(harness.sentMessages[0])
    const challenge = [...harness.challenges.values()][0]

    const malformedResponse = await harness.verify(csrf, 'invalid')
    const unknownResponse = await harness.verify(csrf, 'a'.repeat(43))
    harness.setNow(challenge.expiresAt)
    const expiredResponse = await harness.verify(csrf, token)
    const bodies = await Promise.all([
      malformedResponse.json(),
      unknownResponse.json(),
      expiredResponse.json(),
    ])

    assert.ok(
      [malformedResponse, unknownResponse, expiredResponse].every(
        (response) => response.status === 400,
      ),
    )
    assert.deepEqual(
      bodies.map(({ code, message }) => ({ code, message })),
      Array.from({ length: 3 }, () => ({
        code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
        message: 'This verification link is invalid, expired, or already used.',
      })),
    )
    assert.equal(
      harness.accounts.get([...harness.accounts.keys()][0]).isEmailVerified,
      false,
    )
  })
})

test('resend is authenticated, rate-limited per challenge, and rotates the single-use token', async () => {
  await withHarness({}, async (harness) => {
    const csrf = await harness.getCsrf()
    const { sessionCookie } = await harness.signup(csrf)
    await waitForMessages(harness.sentMessages, 1)
    const firstToken = tokenFromMessage(harness.sentMessages[0])

    const immediateResend = await harness.resend(csrf, sessionCookie)
    assert.equal(immediateResend.status, 429)

    harness.setNow(new Date('2027-01-02T00:01:00.000Z'))
    const resendResponse = await harness.resend(csrf, sessionCookie)
    assert.equal(resendResponse.status, 202)
    await waitForMessages(harness.sentMessages, 2)
    const secondToken = tokenFromMessage(harness.sentMessages[1])
    assert.notEqual(secondToken, firstToken)

    const oldTokenResponse = await harness.verify(csrf, firstToken)
    assert.equal(oldTokenResponse.status, 400)
    const newTokenResponse = await harness.verify(csrf, secondToken)
    assert.equal(newTokenResponse.status, 200)
  })
})

test('verification resend reports missing SMTP without changing signup behavior', async () => {
  await withHarness({ smtp: null, hasVerificationMailer: false }, async (harness) => {
    const csrf = await harness.getCsrf()
    const { body, response, sessionCookie } = await harness.signup(csrf)
    assert.equal(response.status, 201)
    assert.equal(body.user.isEmailVerified, false)

    const resendResponse = await harness.resend(csrf, sessionCookie)
    assert.equal(resendResponse.status, 503)
    assert.equal(
      (await resendResponse.json()).code,
      'EMAIL_VERIFICATION_EMAIL_NOT_CONFIGURED',
    )
    assert.equal(harness.challenges.size, 0)
  })
})

test('email verification schema stores only a unique hash with expiration', () => {
  assert.equal(
    EmailVerificationChallenge.schema.path('tokenHash').options.select,
    false,
  )
  assert.equal(
    EmailVerificationChallenge.schema.path('expiresAt').options.expires,
    0,
  )
  assert.ok(
    EmailVerificationChallenge.schema.indexes().some(
      ([keys, options]) => keys.userId === 1 && options.unique === true,
    ),
  )
  assert.ok(
    EmailVerificationChallenge.schema.indexes().some(
      ([keys, options]) => keys.tokenHash === 1 && options.unique === true,
    ),
  )
})

test('verification mailer sends the FINIT link through the configured SMTP transport', async () => {
  let transportSettings
  let message
  const sendVerification = createEmailVerificationMailer(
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

  await sendVerification({
    email: 'person@example.test',
    name: '<Person>',
    verificationUrl: 'https://finit.example/verify-email?token=abc&next=1',
  })

  assert.equal(transportSettings.host, 'smtp.example.test')
  assert.equal(transportSettings.auth.pass, 'smtp-password')
  assert.equal(message.from, 'no-reply@example.test')
  assert.equal(message.to, 'person@example.test')
  assert.match(message.subject, /FINIT/)
  assert.match(message.text, /expires in 24 hours/)
  assert.match(message.html, /&lt;Person&gt;/)
  assert.match(message.html, /token=abc&amp;next=1/)
})
