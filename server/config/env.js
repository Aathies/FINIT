export function readServerConfig(env = process.env) {
  const mongoUri = env.MONGODB_URI?.trim()
  if (!mongoUri || !/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error('MONGODB_URI must be set to a MongoDB connection string.')
  }

  const jwtSecret = env.JWT_SECRET?.trim()
  if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes.')
  }

  const clientUrl = env.CLIENT_URL || 'http://localhost:5173'
  let clientOrigin

  try {
    const parsedClientUrl = new URL(clientUrl)
    if (
      !['http:', 'https:'].includes(parsedClientUrl.protocol) ||
      parsedClientUrl.username ||
      parsedClientUrl.password ||
      parsedClientUrl.pathname !== '/' ||
      parsedClientUrl.search ||
      parsedClientUrl.hash
    ) {
      throw new Error()
    }
    clientOrigin = parsedClientUrl.origin
  } catch {
    throw new Error('CLIENT_URL must be an HTTP(S) origin without a path.')
  }

  const port = Number(env.PORT || 5000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.')
  }

  return {
    clientOrigin,
    jwtSecret,
    mongoUri,
    nodeEnv: env.NODE_ENV || 'development',
    port,
  }
}
