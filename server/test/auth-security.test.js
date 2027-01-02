import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import cookieParser from 'cookie-parser'
import express from 'express'
import test from 'node:test'
import bcrypt from 'bcrypt'
import { createAuthRouter } from '../routes/auth.js'
import {
  csrfCookieOptions,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
  verifySessionToken,
} from '../config/session.js'
import { HttpError } from '../errors/HttpError.js'
import { errorHandler } from '../middleware/errorHandler.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import User, { toPublicUser } from '../models/User.js'

test('session JWTs are signed, scoped, and reject invalid tokens', () => {
  const secret = randomBytes(64).toString('hex')
  const token = signSessionToken('user-id', secret)
  const claims = verifySessionToken(token, secret)

  assert.equal(claims.sub, 'user-id')
  assert.equal(claims.ver, 0)
  assert.equal(claims.iss, 'finit-api')
  assert.equal(claims.aud, 'taskpilot-client')
  assert.equal(verifySessionToken(token, randomBytes(64).toString('hex')), null)
  assert.equal(verifySessionToken('not-a-token', secret), null)
})

test('session cookies are HTTP-only and production cookies require HTTPS', () => {
  const developmentOptions = sessionCookieOptions('development')
  const productionOptions = sessionCookieOptions('production')
  const csrfOptions = csrfCookieOptions('production')

  assert.equal(SESSION_COOKIE_NAME, 'finit_session')
  assert.equal(developmentOptions.httpOnly, true)
  assert.equal(developmentOptions.secure, false)
  assert.equal(developmentOptions.sameSite, 'lax')
  assert.equal(productionOptions.httpOnly, true)
  assert.equal(productionOptions.secure, true)
  assert.equal(productionOptions.sameSite, 'none')
  assert.equal(csrfOptions.httpOnly, false)
  assert.equal(csrfOptions.secure, true)
})

test('CSRF middleware accepts only matching tokens from the configured origin', () => {
  const csrfProtection = createCsrfProtection('https://taskpilot.example')
  const token = randomBytes(32).toString('base64url')
  const run = (origin, cookieToken, headerToken) => {
    let nextError
    csrfProtection(
      {
        cookies: { finit_csrf: cookieToken },
        get(name) {
          return name === 'origin' ? origin : headerToken
        },
      },
      {},
      (error) => {
        nextError = error
      },
    )
    return nextError
  }

  assert.equal(run('https://taskpilot.example', token, token), undefined)
  assert.ok(run('https://attacker.example', token, token) instanceof HttpError)
  assert.equal(run('https://taskpilot.example', token, 'different-token').statusCode, 403)
})

test('user schema stores a non-selectable password hash and verifies passwords', async () => {
  const password = 'Unit-test-only-password'
  const passwordHash = await bcrypt.hash(password, 4)
  const user = new User({
    name: 'Test User',
    email: 'unit-test@example.invalid',
    passwordHash,
  })

  assert.equal(User.schema.path('email').options.unique, true)
  assert.equal(User.schema.path('passwordHash').options.select, false)
  assert.equal(User.schema.path('profileImage').defaultValue, null)
  assert.equal(User.schema.path('timezone').defaultValue, 'Asia/Kolkata')
  assert.equal(User.schema.path('isEmailVerified').defaultValue, false)
  assert.equal(User.schema.path('sessionVersion').defaultValue, 0)
  assert.notEqual(user.passwordHash, password)
  assert.equal(user.profileImage, null)
  assert.equal(user.timezone, 'Asia/Kolkata')
  assert.equal(user.isEmailVerified, false)
  assert.equal(user.sessionVersion, 0)
  assert.equal(await user.comparePassword(password), true)
  assert.equal(await user.comparePassword('incorrect password'), false)
})

test('public users preserve valid timezones and fall back for missing or invalid values', () => {
  const baseUser = {
    _id: 'user-id',
    name: 'Test User',
    email: 'test@example.invalid',
    isEmailVerified: true,
  }

  assert.equal(toPublicUser({ ...baseUser, timezone: 'UTC' }).timezone, 'UTC')
  assert.equal(
    toPublicUser({ ...baseUser, timezone: 'America/Los_Angeles' }).timezone,
    'America/Los_Angeles',
  )
  assert.equal(toPublicUser(baseUser).timezone, 'Asia/Kolkata')
  assert.equal(
    toPublicUser({ ...baseUser, timezone: 'Not/A_Timezone' }).timezone,
    'Asia/Kolkata',
  )
})

test('auth routes validate registration, authenticate sessions, and clear logout cookies', async () => {
  const config = {
    clientOrigin: 'http://localhost:5173',
    jwtSecret: randomBytes(64).toString('hex'),
    nodeEnv: 'development',
  }
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', createAuthRouter(config))
  app.use(errorHandler)

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`
  const accounts = new Map()
  const originalMethods = {
    create: User.create,
    findById: User.findById,
    findOne: User.findOne,
  }

  User.create = async (details) => {
    if (accounts.has(details.email)) {
      const error = new Error('Duplicate email')
      error.code = 11000
      throw error
    }

    const user = new User(details)
    accounts.set(user.email, user)
    return user
  }
  User.findOne = (filter) => ({
    select() {
      return Promise.resolve(accounts.get(filter.email) || null)
    },
  })
  User.findById = (id) => ({
    select() {
      return {
        async lean() {
          const user = [...accounts.values()].find(
            (account) => String(account._id) === String(id),
          )
          return user
            ? { _id: user._id, name: user.name, email: user.email }
            : null
        },
      }
    },
  })

  function getSetCookie(response, name) {
    const header = response.headers.get('set-cookie') || ''
    return header
      .split(';', 1)[0]
      .startsWith(`${name}=`)
      ? header
      : ''
  }

  try {
    const unauthenticatedMe = await fetch(`${baseUrl}/me`)
    assert.equal(unauthenticatedMe.status, 401)
    assert.equal((await unauthenticatedMe.json()).code, 'UNAUTHENTICATED')

    const csrfResponse = await fetch(`${baseUrl}/csrf`)
    const csrfBody = await csrfResponse.json()
    const csrfCookie = getSetCookie(csrfResponse, 'finit_csrf').split(';', 1)[0]
    assert.equal(csrfResponse.status, 200)
    assert.ok(csrfBody.csrfToken)
    assert.ok(csrfCookie)

    const mutationHeaders = {
      'content-type': 'application/json',
      cookie: csrfCookie,
      origin: config.clientOrigin,
      'x-csrf-token': csrfBody.csrfToken,
    }
    const invalidSignup = await fetch(`${baseUrl}/signup`, {
      method: 'POST',
      headers: mutationHeaders,
      body: JSON.stringify({
        name: 'Test User',
        email: 'not-an-email',
        password: 'short',
      }),
    })
    assert.equal(invalidSignup.status, 400)
    assert.equal((await invalidSignup.json()).code, 'INVALID_EMAIL')

    const password = 'Route-test-password-123'
    const signupResponse = await fetch(`${baseUrl}/signup`, {
      method: 'POST',
      headers: mutationHeaders,
      body: JSON.stringify({
        name: 'Test User',
        email: 'ROUTE-TEST@example.invalid',
        password,
      }),
    })
    const signupBody = await signupResponse.json()
    const sessionCookie = getSetCookie(signupResponse, SESSION_COOKIE_NAME)
    assert.equal(signupResponse.status, 201)
    assert.equal(signupBody.user.email, 'route-test@example.invalid')
    assert.equal(signupBody.user.timezone, 'Asia/Kolkata')
    assert.equal('password' in signupBody.user, false)
    assert.equal('passwordHash' in signupBody.user, false)
    assert.match(sessionCookie, /HttpOnly/i)
    assert.notEqual(accounts.get('route-test@example.invalid').passwordHash, password)
    assert.equal(
      await bcrypt.compare(
        password,
        accounts.get('route-test@example.invalid').passwordHash,
      ),
      true,
    )

    const duplicateSignup = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: mutationHeaders,
      body: JSON.stringify({
        name: 'Test User',
        email: 'route-test@example.invalid',
        password,
      }),
    })
    assert.equal(duplicateSignup.status, 409)
    assert.equal((await duplicateSignup.json()).code, 'DUPLICATE_EMAIL')

    const authenticatedMe = await fetch(`${baseUrl}/me`, {
      headers: { cookie: sessionCookie.split(';', 1)[0] },
    })
    assert.equal(authenticatedMe.status, 200)
    assert.equal(
      (await authenticatedMe.json()).user.email,
      'route-test@example.invalid',
    )

    const invalidLogin = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: mutationHeaders,
      body: JSON.stringify({
        email: 'route-test@example.invalid',
        password: 'incorrect-password',
      }),
    })
    assert.equal(invalidLogin.status, 401)
    assert.equal((await invalidLogin.json()).code, 'INVALID_CREDENTIALS')

    const loginResponse = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: mutationHeaders,
      body: JSON.stringify({
        email: 'ROUTE-TEST@example.invalid',
        password,
      }),
    })
    assert.equal(loginResponse.status, 200)
    assert.match(getSetCookie(loginResponse, SESSION_COOKIE_NAME), /HttpOnly/i)

    const logoutResponse = await fetch(`${baseUrl}/logout`, {
      method: 'POST',
      headers: {
        ...mutationHeaders,
        cookie: `${csrfCookie}; ${sessionCookie.split(';', 1)[0]}`,
      },
      body: JSON.stringify({}),
    })
    assert.equal(logoutResponse.status, 200)
    const clearedSessionCookie = getSetCookie(
      logoutResponse,
      SESSION_COOKIE_NAME,
    )
    assert.match(clearedSessionCookie, /^finit_session=;/i)
    assert.match(clearedSessionCookie, /Expires=Thu, 01 Jan 1970/i)

    const meAfterBrowserLogout = await fetch(`${baseUrl}/me`)
    assert.equal(meAfterBrowserLogout.status, 401)

    const copiedTokenAfterLogout = await fetch(`${baseUrl}/me`, {
      headers: { cookie: sessionCookie.split(';', 1)[0] },
    })
    assert.equal(copiedTokenAfterLogout.status, 200)
  } finally {
    User.create = originalMethods.create
    User.findById = originalMethods.findById
    User.findOne = originalMethods.findOne
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
