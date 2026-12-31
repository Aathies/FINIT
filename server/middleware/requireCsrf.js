import { timingSafeEqual } from 'node:crypto'
import { CSRF_COOKIE_NAME } from '../config/session.js'
import { HttpError } from '../errors/HttpError.js'

export function createCsrfProtection(clientOrigin) {
  return function requireCsrf(request, _response, next) {
    const cookieToken = request.cookies?.[CSRF_COOKIE_NAME]
    const headerToken = request.get('x-csrf-token')

    if (
      request.get('origin') !== clientOrigin ||
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      cookieToken.length > 128 ||
      headerToken.length > 128
    ) {
      return next(new HttpError(403, 'CSRF_INVALID', 'Request verification failed. Please try again.'))
    }

    const cookieBuffer = Buffer.from(cookieToken)
    const headerBuffer = Buffer.from(headerToken)
    if (
      cookieBuffer.length === 0 ||
      cookieBuffer.length !== headerBuffer.length ||
      !timingSafeEqual(cookieBuffer, headerBuffer)
    ) {
      return next(new HttpError(403, 'CSRF_INVALID', 'Request verification failed. Please try again.'))
    }

    return next()
  }
}
