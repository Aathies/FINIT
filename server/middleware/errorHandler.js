import { HttpError } from '../errors/HttpError.js'

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) {
    return next(error)
  }

  const statusCode = Number(error.statusCode || error.status) || 500
  const isInternalError = statusCode >= 500 && !(error instanceof HttpError)
  const message = isInternalError
    ? 'Internal server error'
    : error.message || 'Request failed'

  if (isInternalError) {
    const errorCode =
      error.code === undefined ? '' : `; code ${String(error.code)}`
    console.error(`Unhandled API error (${error.name || 'Error'}${errorCode}).`)
  }

  return response.status(statusCode).json({
    success: false,
    code: isInternalError ? 'INTERNAL_SERVER_ERROR' : error.code || 'REQUEST_FAILED',
    message,
  })
}
