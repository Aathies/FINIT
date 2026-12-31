import { randomBytes } from 'node:crypto'
import bcrypt from 'bcrypt'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import {
  clearSessionCookie,
  CSRF_COOKIE_NAME,
  csrfCookieOptions,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
} from '../config/session.js'
import { HttpError } from '../errors/HttpError.js'
import { createAuthenticationMiddleware } from '../middleware/authenticate.js'
import { createCsrfProtection } from '../middleware/requireCsrf.js'
import User, { toPublicUser } from '../models/User.js'

const BCRYPT_ROUNDS = 12

function requireEmail(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  const email = value.trim().toLowerCase()
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.')
  }

  return email
}

function requirePassword(value, { registration = false } = {}) {
  if (
    typeof value !== 'string' ||
    (registration && Array.from(value).length < 8) ||
    Buffer.byteLength(value, 'utf8') === 0 ||
    Buffer.byteLength(value, 'utf8') > 72
  ) {
    throw new HttpError(
      400,
      'INVALID_PASSWORD',
      registration
        ? 'Password must be at least 8 characters and no more than 72 bytes.'
        : 'Enter a valid password.',
    )
  }

  return value
}

function requireName(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'INVALID_NAME', 'Enter your name.')
  }

  const name = value.trim()
  if (!name || name.length > 80) {
    throw new HttpError(400, 'INVALID_NAME', 'Name must be between 1 and 80 characters.')
  }

  return name
}

function setSession(response, userId, config) {
  const token = signSessionToken(String(userId), config.jwtSecret)
  response.cookie(
    SESSION_COOKIE_NAME,
    token,
    sessionCookieOptions(config.nodeEnv),
  )
}

export function createAuthRouter(config) {
  const router = Router()
  const requireCsrf = createCsrfProtection(config.clientOrigin)
  const authenticate = createAuthenticationMiddleware(config)
  const createAuthLimiter = (limit) =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit,
      standardHeaders: true,
      legacyHeaders: false,
      handler(_request, response) {
        response.status(429).json({
          success: false,
          code: 'RATE_LIMITED',
          message: 'Too many authentication attempts. Please try again later.',
        })
      },
    })

  router.get('/csrf', (request, response) => {
    const token = randomBytes(32).toString('base64url')
    response.set('Cache-Control', 'no-store')
    response.cookie(CSRF_COOKIE_NAME, token, csrfCookieOptions(config.nodeEnv))
    response.status(200).json({ success: true, csrfToken: token })
  })

  const register = async (request, response) => {
    const name = requireName(request.body?.name)
    const email = requireEmail(request.body?.email)
    const password = requirePassword(request.body?.password, { registration: true })
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)

    let user
    try {
      user = await User.create({ name, email, passwordHash })
    } catch (error) {
      if (error?.code === 11000) {
        throw new HttpError(
          409,
          'DUPLICATE_EMAIL',
          'An account with this email already exists.',
        )
      }
      throw error
    }

    setSession(response, user._id, config)
    return response.status(201).json({
      success: true,
      user: toPublicUser(user),
    })
  }

  const registrationLimiter = createAuthLimiter(5)
  router.post('/signup', registrationLimiter, requireCsrf, register)
  router.post('/register', registrationLimiter, requireCsrf, register)

  router.post('/login', createAuthLimiter(10), requireCsrf, async (request, response) => {
    const email = requireEmail(request.body?.email)
    const password = requirePassword(request.body?.password)
    const user = await User.findOne({ email }).select('+passwordHash')

    if (!user || !(await user.comparePassword(password))) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
    }

    setSession(response, user._id, config)
    return response.status(200).json({
      success: true,
      user: toPublicUser(user),
    })
  })

  router.get('/me', authenticate, (request, response) => {
    return response.status(200).json({ success: true, user: request.authUser })
  })

  router.post('/logout', requireCsrf, (_request, response) => {
    clearSessionCookie(response, config.nodeEnv)
    return response.status(200).json({ success: true })
  })

  return router
}
