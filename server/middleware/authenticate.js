import User, { toPublicUser } from '../models/User.js'
import { clearSessionCookie, SESSION_COOKIE_NAME, verifySessionToken } from '../config/session.js'
import { HttpError } from '../errors/HttpError.js'

export function createAuthenticationMiddleware({ jwtSecret, nodeEnv }) {
  return async function authenticate(request, response, next) {
    const token = request.cookies?.[SESSION_COOKIE_NAME]
    const claims = token ? verifySessionToken(token, jwtSecret) : null

    if (!claims || typeof claims !== 'object' || typeof claims.sub !== 'string') {
      clearSessionCookie(response, nodeEnv)
      return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'))
    }

    const user = await User.findById(claims.sub)
      .select('_id name email timezone sessionVersion isEmailVerified')
      .lean()
    if (
      !user ||
      (claims.ver ?? 0) !== (user.sessionVersion ?? 0)
    ) {
      clearSessionCookie(response, nodeEnv)
      return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'))
    }

    request.authUser = toPublicUser(user)
    return next()
  }
}
