import jwt from 'jsonwebtoken'

export const SESSION_COOKIE_NAME = 'finit_session'
export const CSRF_COOKIE_NAME = 'finit_csrf'
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000

const JWT_ISSUER = 'finit-api'
const JWT_AUDIENCE = 'taskpilot-client'

function cookieSecurityOptions(nodeEnv) {
  const isProduction = nodeEnv === 'production'

  return {
    path: '/',
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
  }
}

export function sessionCookieOptions(nodeEnv) {
  return {
    ...cookieSecurityOptions(nodeEnv),
    httpOnly: true,
    maxAge: SESSION_DURATION_MS,
  }
}

export function csrfCookieOptions(nodeEnv) {
  return {
    ...cookieSecurityOptions(nodeEnv),
    httpOnly: false,
    maxAge: SESSION_DURATION_MS,
  }
}

export function clearSessionCookie(response, nodeEnv) {
  const { maxAge: _maxAge, ...options } = sessionCookieOptions(nodeEnv)
  response.clearCookie(SESSION_COOKIE_NAME, options)
}

export function signSessionToken(userId, secret, sessionVersion = 0) {
  return jwt.sign({ sub: userId, ver: sessionVersion }, secret, {
    algorithm: 'HS256',
    audience: JWT_AUDIENCE,
    expiresIn: '7d',
    issuer: JWT_ISSUER,
  })
}

export function verifySessionToken(token, secret) {
  try {
    return jwt.verify(token, secret, {
      algorithms: ['HS256'],
      audience: JWT_AUDIENCE,
      issuer: JWT_ISSUER,
    })
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return null
    }
    throw error
  }
}
