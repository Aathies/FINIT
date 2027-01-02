import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto'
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
import EmailVerificationChallenge from '../models/EmailVerificationChallenge.js'
import PasswordResetChallenge from '../models/PasswordResetChallenge.js'
import User, { toPublicUser } from '../models/User.js'
import { createEmailVerificationMailer } from '../services/emailVerificationMailer.js'
import { createPasswordResetMailer } from '../services/passwordResetMailer.js'
import { requireObjectBody } from '../validation/resources.js'

const BCRYPT_ROUNDS = 12
const EMAIL_VERIFICATION_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000
const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000
const PASSWORD_RESET_CODE_LIFETIME_MS = 10 * 60 * 1000
const PASSWORD_RESET_RESEND_COOLDOWN_MS = 60 * 1000
const MAX_PASSWORD_RESET_ATTEMPTS = 5
const PASSWORD_RESET_REQUEST_MESSAGE =
  'If an account exists for this email, a verification code will be sent shortly.'
const INVALID_PASSWORD_RESET_CODE_MESSAGE =
  'The verification code is invalid or expired.'
const INVALID_PASSWORD_RESET_TOKEN_MESSAGE =
  'Password reset authorization is invalid or expired.'
const INVALID_EMAIL_VERIFICATION_TOKEN_MESSAGE =
  'This verification link is invalid, expired, or already used.'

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

function setSession(response, user, config) {
  const token = signSessionToken(
    String(user._id),
    config.jwtSecret,
    user.sessionVersion ?? 0,
  )
  response.cookie(
    SESSION_COOKIE_NAME,
    token,
    sessionCookieOptions(config.nodeEnv),
  )
}

function hashPasswordResetCode(userId, code, secret) {
  return createHmac('sha256', secret)
    .update(`password-reset:${userId}:${code}`)
    .digest('hex')
}

function hashPasswordResetToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function hashEmailVerificationToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function matchesHash(expectedHash, suppliedHash) {
  if (
    typeof expectedHash !== 'string' ||
    typeof suppliedHash !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(expectedHash) ||
    !/^[a-f0-9]{64}$/i.test(suppliedHash)
  ) {
    return false
  }
  return timingSafeEqual(
    Buffer.from(expectedHash, 'hex'),
    Buffer.from(suppliedHash, 'hex'),
  )
}

function safeMailErrorFields(error) {
  const knownMailErrorCodes = new Set([
    'EAUTH',
    'ECONNECTION',
    'ECONNREFUSED',
    'EDNS',
    'EENVELOPE',
    'EMESSAGE',
    'EPIPE',
    'ESOCKET',
    'ETIMEDOUT',
  ])
  return {
    errorCode: knownMailErrorCodes.has(error?.code)
      ? error.code
      : 'SMTP_SEND_FAILED',
  }
}

export function createAuthRouter(
  config,
  {
    sendVerificationEmail,
    sendPasswordResetCode,
    now = () => new Date(),
    passwordHashRounds = BCRYPT_ROUNDS,
    logMailError = (...args) => console.error(...args),
    logVerificationMailError = (...args) => console.error(...args),
  } = {},
) {
  const router = Router()
  const requireCsrf = createCsrfProtection(config.clientOrigin)
  const authenticate = createAuthenticationMiddleware(config)
  const deliverVerificationEmail =
    sendVerificationEmail ||
    (config.smtp ? createEmailVerificationMailer(config.smtp) : null)
  const deliverPasswordResetCode =
    sendPasswordResetCode ||
    (config.smtp ? createPasswordResetMailer(config.smtp) : null)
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

  async function queueEmailVerification(user) {
    if (!deliverVerificationEmail || user.isEmailVerified) {
      return user.isEmailVerified ? 'verified' : 'unconfigured'
    }

    const currentTime = now()
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(
      currentTime.getTime() + EMAIL_VERIFICATION_TOKEN_LIFETIME_MS,
    )
    const challengeFields = {
      tokenHash: hashEmailVerificationToken(token),
      expiresAt,
      resendAvailableAt: new Date(
        currentTime.getTime() + EMAIL_VERIFICATION_RESEND_COOLDOWN_MS,
      ),
    }
    const userId = user._id || user.id
    const existingChallenge = await EmailVerificationChallenge.findOne({
      userId,
    }).select('_id')
    let challengeCreated = false

    if (existingChallenge) {
      const updatedChallenge =
        await EmailVerificationChallenge.findOneAndUpdate(
          {
            _id: existingChallenge._id,
            $or: [
              { resendAvailableAt: { $lte: currentTime } },
              { resendAvailableAt: { $exists: false } },
            ],
          },
          { $set: challengeFields },
          { new: true },
        )
      challengeCreated = Boolean(updatedChallenge)
    } else {
      try {
        await EmailVerificationChallenge.create({ userId, ...challengeFields })
        challengeCreated = true
      } catch (error) {
        if (error?.code !== 11000) {
          throw error
        }
      }
    }

    if (!challengeCreated) {
      return 'cooldown'
    }

    const verificationUrl = new URL('/verify-email', config.clientOrigin)
    verificationUrl.searchParams.set('token', token)
    void deliverVerificationEmail({
      email: user.email,
      name: user.name,
      verificationUrl: verificationUrl.toString(),
    }).catch((error) => {
      logVerificationMailError(
        'Email verification delivery failed.',
        safeMailErrorFields(error),
      )
    })
    return 'queued'
  }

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

    setSession(response, user, config)
    if (deliverVerificationEmail) {
      void queueEmailVerification(user).catch((error) => {
        logVerificationMailError(
          'Email verification request could not be created.',
          safeMailErrorFields(error),
        )
      })
    }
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

    setSession(response, user, config)
    return response.status(200).json({
      success: true,
      user: toPublicUser(user),
    })
  })

  router.get('/me', authenticate, (request, response) => {
    return response.status(200).json({ success: true, user: request.authUser })
  })

  router.get('/verification/status', authenticate, (_request, response) => {
    return response.status(200).json({
      success: true,
      isEmailVerified: _request.authUser.isEmailVerified,
    })
  })

  router.post(
    '/verification/resend',
    createAuthLimiter(5),
    authenticate,
    requireCsrf,
    async (request, response) => {
      if (!deliverVerificationEmail) {
        throw new HttpError(
          503,
          'EMAIL_VERIFICATION_EMAIL_NOT_CONFIGURED',
          'Email verification is not configured. Please contact support.',
        )
      }

      const result = await queueEmailVerification(request.authUser)
      if (result === 'cooldown') {
        throw new HttpError(
          429,
          'EMAIL_VERIFICATION_RESEND_COOLDOWN',
          'Please wait before requesting another verification email.',
        )
      }

      return response.status(202).json({
        success: true,
        message:
          result === 'verified'
            ? 'This account’s email address is already verified.'
            : 'A verification link will be sent if this account still needs verification.',
      })
    },
  )

  router.post(
    '/verify-email',
    createAuthLimiter(10),
    requireCsrf,
    async (request, response) => {
      const body = requireObjectBody(request.body)
      if (
        Object.keys(body).some((field) => field !== 'token') ||
        typeof body.token !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(body.token)
      ) {
        throw new HttpError(
          400,
          'INVALID_EMAIL_VERIFICATION_TOKEN',
          INVALID_EMAIL_VERIFICATION_TOKEN_MESSAGE,
        )
      }

      const challenge = await EmailVerificationChallenge.findOneAndDelete({
        tokenHash: hashEmailVerificationToken(body.token),
        expiresAt: { $gt: now() },
      })
      if (!challenge) {
        throw new HttpError(
          400,
          'INVALID_EMAIL_VERIFICATION_TOKEN',
          INVALID_EMAIL_VERIFICATION_TOKEN_MESSAGE,
        )
      }

      const user = await User.findByIdAndUpdate(
        challenge.userId,
        { $set: { isEmailVerified: true } },
        { new: true },
      )
      if (!user) {
        throw new HttpError(
          400,
          'INVALID_EMAIL_VERIFICATION_TOKEN',
          INVALID_EMAIL_VERIFICATION_TOKEN_MESSAGE,
        )
      }

      return response.status(200).json({
        success: true,
        isEmailVerified: true,
      })
    },
  )

  async function requestPasswordReset(request, response) {
    if (!deliverPasswordResetCode) {
      throw new HttpError(
        503,
        'PASSWORD_RESET_EMAIL_NOT_CONFIGURED',
        'Password recovery is not configured. Please contact support.',
      )
    }

    const body = requireObjectBody(request.body)
    const email = requireEmail(body.email)
    const user = await User.findOne({ email }).select('_id email')
    if (user) {
      const currentTime = now()
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      const otpExpiresAt = new Date(
        currentTime.getTime() + PASSWORD_RESET_CODE_LIFETIME_MS,
      )
      const challengeFields = {
        otpHash: hashPasswordResetCode(user._id, code, config.jwtSecret),
        otpExpiresAt,
        attempts: 0,
        resendAvailableAt: new Date(
          currentTime.getTime() + PASSWORD_RESET_RESEND_COOLDOWN_MS,
        ),
        expiresAt: otpExpiresAt,
      }

      const existingChallenge = await PasswordResetChallenge.findOne({
        userId: user._id,
      }).select('_id')
      let challengeCreated = false

      if (existingChallenge) {
        const updatedChallenge =
          await PasswordResetChallenge.findOneAndUpdate(
            {
              _id: existingChallenge._id,
              $or: [
                { resendAvailableAt: { $lte: currentTime } },
                { resendAvailableAt: { $exists: false } },
              ],
            },
            {
              $set: challengeFields,
              $unset: {
                resetTokenHash: 1,
                resetTokenExpiresAt: 1,
              },
            },
            { new: true },
          )
        challengeCreated = Boolean(updatedChallenge)
      } else {
        try {
          await PasswordResetChallenge.create({
            userId: user._id,
            ...challengeFields,
          })
          challengeCreated = true
        } catch (error) {
          if (error?.code !== 11000) {
            throw error
          }
        }
      }

      if (challengeCreated) {
        void deliverPasswordResetCode({ email: user.email, code }).catch((error) => {
          logMailError(
            'Password reset email delivery failed.',
            safeMailErrorFields(error),
          )
        })
      }
    }

    return response.status(202).json({
      success: true,
      message: PASSWORD_RESET_REQUEST_MESSAGE,
    })
  }

  const requestPasswordResetLimiter = createAuthLimiter(5)
  router.post(
    '/forgot-password',
    requestPasswordResetLimiter,
    requireCsrf,
    requestPasswordReset,
  )
  router.post(
    '/forgot-password/resend',
    requestPasswordResetLimiter,
    requireCsrf,
    requestPasswordReset,
  )
  router.post(
    '/forgot-password/verify',
    createAuthLimiter(10),
    requireCsrf,
    async (request, response) => {
      const body = requireObjectBody(request.body)
      const email = requireEmail(body.email)
      const code = body.code
      if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_CODE',
          INVALID_PASSWORD_RESET_CODE_MESSAGE,
        )
      }

      const user = await User.findOne({ email }).select('_id')
      if (!user) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_CODE',
          INVALID_PASSWORD_RESET_CODE_MESSAGE,
        )
      }

      const currentTime = now()
      const challenge = await PasswordResetChallenge.findOneAndUpdate(
        {
          userId: user._id,
          otpHash: { $exists: true },
          otpExpiresAt: { $gt: currentTime },
          attempts: { $lt: MAX_PASSWORD_RESET_ATTEMPTS },
        },
        { $inc: { attempts: 1 } },
        { new: true },
      ).select('+otpHash')

      if (!challenge || !challenge.otpHash) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_CODE',
          INVALID_PASSWORD_RESET_CODE_MESSAGE,
        )
      }

      const suppliedHash = hashPasswordResetCode(
        user._id,
        code,
        config.jwtSecret,
      )
      if (!matchesHash(challenge.otpHash, suppliedHash)) {
        if (challenge.attempts >= MAX_PASSWORD_RESET_ATTEMPTS) {
          await PasswordResetChallenge.updateOne(
            { _id: challenge._id, otpHash: challenge.otpHash },
            { $unset: { otpHash: 1, otpExpiresAt: 1 } },
          )
        }
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_CODE',
          INVALID_PASSWORD_RESET_CODE_MESSAGE,
        )
      }

      const resetToken = randomBytes(32).toString('base64url')
      const resetTokenExpiresAt = new Date(
        currentTime.getTime() + PASSWORD_RESET_CODE_LIFETIME_MS,
      )
      const verifiedChallenge =
        await PasswordResetChallenge.findOneAndUpdate(
          {
            _id: challenge._id,
            otpHash: challenge.otpHash,
            attempts: challenge.attempts,
            otpExpiresAt: { $gt: currentTime },
          },
          {
            $unset: { otpHash: 1, otpExpiresAt: 1 },
            $set: {
              resetTokenHash: hashPasswordResetToken(resetToken),
              resetTokenExpiresAt,
              expiresAt: resetTokenExpiresAt,
            },
          },
          { new: true },
        )

      if (!verifiedChallenge) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_CODE',
          INVALID_PASSWORD_RESET_CODE_MESSAGE,
        )
      }

      return response.status(200).json({ success: true, resetToken })
    },
  )
  router.post(
    '/forgot-password/reset',
    createAuthLimiter(10),
    requireCsrf,
    async (request, response) => {
      const body = requireObjectBody(request.body)
      const password = requirePassword(body.password, { registration: true })
      if (password !== body.confirmPassword) {
        throw new HttpError(
          400,
          'PASSWORDS_DO_NOT_MATCH',
          'The passwords do not match.',
        )
      }
      if (
        typeof body.resetToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(body.resetToken)
      ) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_TOKEN',
          INVALID_PASSWORD_RESET_TOKEN_MESSAGE,
        )
      }

      const passwordHash = await bcrypt.hash(password, passwordHashRounds)
      const currentTime = now()
      const challenge = await PasswordResetChallenge.findOneAndDelete({
        resetTokenHash: hashPasswordResetToken(body.resetToken),
        resetTokenExpiresAt: { $gt: currentTime },
      })
      if (!challenge) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_TOKEN',
          INVALID_PASSWORD_RESET_TOKEN_MESSAGE,
        )
      }

      const user = await User.findOneAndUpdate(
        { _id: challenge.userId },
        {
          $set: { passwordHash },
          $inc: { sessionVersion: 1 },
        },
        { new: true },
      )
      if (!user) {
        throw new HttpError(
          400,
          'INVALID_PASSWORD_RESET_TOKEN',
          INVALID_PASSWORD_RESET_TOKEN_MESSAGE,
        )
      }

      clearSessionCookie(response, config.nodeEnv)
      return response.status(200).json({
        success: true,
        message: 'Your password has been reset. Please sign in.',
      })
    },
  )

  router.post('/logout', requireCsrf, (_request, response) => {
    clearSessionCookie(response, config.nodeEnv)
    return response.status(200).json({ success: true })
  })

  return router
}
