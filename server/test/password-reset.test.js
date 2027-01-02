import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import bcrypt from 'bcrypt'
import cookieParser from 'cookie-parser'
import express from 'express'
import mongoose from 'mongoose'
import test from 'node:test'
import { errorHandler } from '../middleware/errorHandler.js'
import PasswordResetChallenge from '../models/PasswordResetChallenge.js'
import User from '../models/User.js'
import { createAuthRouter } from '../routes/auth.js'

function fakeQuery(resolve) {
  let result
  const execute = () => {
    if (!result) {
      result = Promise.resolve().then(resolve)
    }
    return result
  }
  return {
    lean() {
      return this
    },
    select() {
      return this
    },
    then(onFulfilled, onRejected) {
      return execute().then(onFulfilled, onRejected)
    },
  }
}

function matchesValue(actual, expected) {
  if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
    if ('$exists' in expected) {
      return expected.$exists ? actual !== undefined : actual === undefined
    }
    if ('$gt' in expected) {
      return actual > expected.$gt
    }
    if ('$gte' in expected) {
      return actual >= expected.$gte
    }
    if ('$lt' in expected) {
      return actual < expected.$lt
    }
    if ('$lte' in expected) {
      return actual <= expected.$lte
    }
  }
  return String(actual) === String(expected)
}

function matchesDocument(document, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return expected.some((condition) => matchesDocument(document, condition))
    }
    return matchesValue(document[key], expected)
  })
}

function applyUpdate(document, update) {
  for (const [key, value] of Object.entries(update.$set || {})) {
    document[key] = value
  }
  for (const [key, value] of Object.entries(update.$inc || {})) {
    document[key] = (document[key] || 0) + value
  }
  for (const key of Object.keys(update.$unset || {})) {
    delete document[key]
  }
}

test('unconfigured password recovery returns the safe API error response', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: randomBytes(64).toString('hex'),
    nodeEnv: 'development',
    smtp: null,
  }
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', createAuthRouter(config))
  app.use(errorHandler)

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`

  try {
    const csrfResponse = await fetch(`${baseUrl}/csrf`)
    const csrfBody = await csrfResponse.json()
    const csrfCookie = (csrfResponse.headers.get('set-cookie') || '').split(';', 1)[0]
    const response = await fetch(`${baseUrl}/forgot-password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: csrfCookie,
        origin: config.clientOrigin,
        'x-csrf-token': csrfBody.csrfToken,
      },
      body: JSON.stringify({ email: 'user@example.test' }),
    })

    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), {
      success: false,
      code: 'PASSWORD_RESET_EMAIL_NOT_CONFIGURED',
      message: 'Password recovery is not configured. Please contact support.',
    })
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('password reset codes expire, cooldowns and attempts are enforced, and reset is one-time', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: randomBytes(64).toString('hex'),
    nodeEnv: 'development',
  }
  const oldPassword = 'old-route-test-password'
  const account = new User({
    name: 'Reset Test',
    email: 'reset-test@example.invalid',
    passwordHash: await bcrypt.hash(oldPassword, 4),
  })
  const accounts = new Map([[account.email, account]])
  const challenges = new Map()
  const deliveries = []
  const mailLogs = []
  const originalUserMethods = {
    findById: User.findById,
    findOne: User.findOne,
    findOneAndUpdate: User.findOneAndUpdate,
  }
  const originalChallengeMethods = {
    create: PasswordResetChallenge.create,
    findOne: PasswordResetChallenge.findOne,
    findOneAndDelete: PasswordResetChallenge.findOneAndDelete,
    findOneAndUpdate: PasswordResetChallenge.findOneAndUpdate,
    updateOne: PasswordResetChallenge.updateOne,
  }

  User.findOne = (filter) =>
    fakeQuery(() => accounts.get(filter.email) || null)
  User.findById = (id) =>
    fakeQuery(() => {
      const user = [...accounts.values()].find(
        (candidate) => String(candidate._id) === String(id),
      )
      return user
        ? {
            _id: user._id,
            name: user.name,
            email: user.email,
            timezone: user.timezone,
            sessionVersion: user.sessionVersion,
          }
        : null
    })
  User.findOneAndUpdate = (filter, update) =>
    fakeQuery(() => {
      const user = [...accounts.values()].find((candidate) =>
        matchesDocument(candidate, filter),
      )
      if (!user) {
        return null
      }
      applyUpdate(user, update)
      return user
    })

  PasswordResetChallenge.findOne = (filter) =>
    fakeQuery(
      () =>
        [...challenges.values()].find((challenge) =>
          matchesDocument(challenge, filter),
        ) || null,
    )
  PasswordResetChallenge.create = async (values) => {
    if ([...challenges.values()].some((item) => String(item.userId) === String(values.userId))) {
      const error = new Error('Duplicate challenge')
      error.code = 11000
      throw error
    }
    const challenge = {
      _id: new mongoose.Types.ObjectId(),
      ...values,
    }
    challenges.set(String(challenge._id), challenge)
    return challenge
  }
  PasswordResetChallenge.findOneAndUpdate = (filter, update) =>
    fakeQuery(() => {
      const challenge = [...challenges.values()].find((candidate) =>
        matchesDocument(candidate, filter),
      )
      if (!challenge) {
        return null
      }
      applyUpdate(challenge, update)
      return challenge
    })
  PasswordResetChallenge.updateOne = async (filter, update) => {
    const challenge = [...challenges.values()].find((candidate) =>
      matchesDocument(candidate, filter),
    )
    if (challenge) {
      applyUpdate(challenge, update)
    }
    return { matchedCount: challenge ? 1 : 0 }
  }
  PasswordResetChallenge.findOneAndDelete = (filter) =>
    fakeQuery(() => {
      const challenge = [...challenges.values()].find((candidate) =>
        matchesDocument(candidate, filter),
      )
      if (challenge) {
        challenges.delete(String(challenge._id))
      }
      return challenge || null
    })

  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use(
    '/api/auth',
    createAuthRouter(config, {
      passwordHashRounds: 4,
      sendPasswordResetCode: async (delivery) => {
        deliveries.push(delivery)
        const error = new Error(`Delivery failed for OTP ${delivery.code}`)
        error.name = `OTP-${delivery.code}`
        error.code = `OTP_${delivery.code}`
        throw error
      },
      logMailError: (...args) => mailLogs.push(args),
    }),
  )
  app.use(errorHandler)

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`

  function cookieFrom(response, cookieName) {
    const cookie = response.headers.get('set-cookie') || ''
    return cookie.split(';', 1)[0].startsWith(`${cookieName}=`)
      ? cookie.split(';', 1)[0]
      : ''
  }

  try {
    const csrfResponse = await fetch(`${baseUrl}/csrf`)
    const csrfBody = await csrfResponse.json()
    const csrfCookie = cookieFrom(csrfResponse, 'finit_csrf')
    const headers = {
      'content-type': 'application/json',
      cookie: csrfCookie,
      origin: config.clientOrigin,
      'x-csrf-token': csrfBody.csrfToken,
    }
    const post = (path, body, requestHeaders = headers) =>
      fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify(body),
      })

    const loginResponse = await post('/login', {
      email: account.email,
      password: oldPassword,
    })
    assert.equal(loginResponse.status, 200)
    const oldSessionCookie = cookieFrom(loginResponse, 'finit_session')
    assert.ok(oldSessionCookie)

    const unknownEmailResponse = await post('/forgot-password', {
      email: 'unknown@example.invalid',
    })
    const unknownEmailBody = await unknownEmailResponse.json()
    assert.equal(unknownEmailResponse.status, 202)
    assert.equal(deliveries.length, 0)

    const requestResponse = await post('/forgot-password', {
      email: account.email,
    })
    const requestBody = await requestResponse.json()
    assert.equal(requestResponse.status, 202)
    assert.deepEqual(requestBody, unknownEmailBody)
    assert.equal(deliveries.length, 1)
    assert.match(deliveries[0].code, /^\d{6}$/)
    await new Promise((resolve) => setImmediate(resolve))
    const loggedMailFailure = JSON.stringify(mailLogs)
    assert.doesNotMatch(loggedMailFailure, new RegExp(deliveries[0].code))
    assert.doesNotMatch(loggedMailFailure, /Delivery failed/)
    assert.doesNotMatch(loggedMailFailure, /OTP_/)

    let challenge = [...challenges.values()][0]
    assert.notEqual(challenge.otpHash, deliveries[0].code)
    assert.ok(challenge.otpExpiresAt.getTime() > Date.now())
    assert.ok(
      challenge.otpExpiresAt.getTime() - Date.now() <= 10 * 60 * 1000,
    )
    assert.ok(challenge.resendAvailableAt.getTime() > Date.now())

    const cooldownResponse = await post('/forgot-password/resend', {
      email: account.email,
    })
    assert.equal(cooldownResponse.status, 202)
    assert.deepEqual(await cooldownResponse.json(), unknownEmailBody)
    assert.equal(deliveries.length, 1)

    const wrongCode =
      deliveries[0].code === '000000' ? '000001' : '000000'
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const verifyResponse = await post('/forgot-password/verify', {
        email: account.email,
        code: wrongCode,
      })
      assert.equal(verifyResponse.status, 400)
      assert.equal(
        (await verifyResponse.json()).message,
        'The verification code is invalid or expired.',
      )
    }
    challenge = [...challenges.values()][0]
    assert.equal(challenge.attempts, 5)
    assert.equal(challenge.otpHash, undefined)

    challenge.resendAvailableAt = new Date(0)
    const resendResponse = await post('/forgot-password/resend', {
      email: account.email,
    })
    assert.equal(resendResponse.status, 202)
    assert.equal(deliveries.length, 2)

    challenge.otpExpiresAt = new Date(Date.now() - 1)
    const expiredCodeResponse = await post('/forgot-password/verify', {
      email: account.email,
      code: deliveries[1].code,
    })
    assert.equal(expiredCodeResponse.status, 400)
    assert.equal(
      (await expiredCodeResponse.json()).message,
      'The verification code is invalid or expired.',
    )

    challenge.resendAvailableAt = new Date(0)
    const nextResendResponse = await post('/forgot-password/resend', {
      email: account.email,
    })
    assert.equal(nextResendResponse.status, 202)
    assert.equal(deliveries.length, 3)
    challenge = [...challenges.values()][0]

    const verifyResponse = await post('/forgot-password/verify', {
      email: account.email,
      code: deliveries[2].code,
    })
    const verifyBody = await verifyResponse.json()
    assert.equal(verifyResponse.status, 200)
    assert.equal(challenge.otpHash, undefined)
    assert.notEqual(challenge.resetTokenHash, verifyBody.resetToken)

    const mismatchResponse = await post('/forgot-password/reset', {
      resetToken: verifyBody.resetToken,
      password: 'new-route-test-password',
      confirmPassword: 'different-password',
    })
    assert.equal(mismatchResponse.status, 400)

    const resetResponse = await post('/forgot-password/reset', {
      resetToken: verifyBody.resetToken,
      password: 'new-route-test-password',
      confirmPassword: 'new-route-test-password',
    })
    assert.equal(resetResponse.status, 200)
    assert.equal(challenges.size, 0)
    assert.equal(account.sessionVersion, 1)

    const reusedTokenResponse = await post('/forgot-password/reset', {
      resetToken: verifyBody.resetToken,
      password: 'another-route-test-password',
      confirmPassword: 'another-route-test-password',
    })
    assert.equal(reusedTokenResponse.status, 400)

    const oldSessionResponse = await fetch(`${baseUrl}/me`, {
      headers: { cookie: oldSessionCookie },
    })
    assert.equal(oldSessionResponse.status, 401)

    const oldPasswordResponse = await post('/login', {
      email: account.email,
      password: oldPassword,
    })
    assert.equal(oldPasswordResponse.status, 401)

    const newPasswordResponse = await post('/login', {
      email: account.email,
      password: 'new-route-test-password',
    })
    assert.equal(newPasswordResponse.status, 200)
    const newSessionCookie = cookieFrom(newPasswordResponse, 'finit_session')
    const authenticatedResponse = await fetch(`${baseUrl}/me`, {
      headers: { cookie: newSessionCookie },
    })
    assert.equal(authenticatedResponse.status, 200)
  } finally {
    User.findById = originalUserMethods.findById
    User.findOne = originalUserMethods.findOne
    User.findOneAndUpdate = originalUserMethods.findOneAndUpdate
    PasswordResetChallenge.create = originalChallengeMethods.create
    PasswordResetChallenge.findOne = originalChallengeMethods.findOne
    PasswordResetChallenge.findOneAndDelete =
      originalChallengeMethods.findOneAndDelete
    PasswordResetChallenge.findOneAndUpdate =
      originalChallengeMethods.findOneAndUpdate
    PasswordResetChallenge.updateOne = originalChallengeMethods.updateOne
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
