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

  const taskReminderHourValue = env.TASK_REMINDER_HOUR?.trim() || '8'
  const taskReminderHour = Number(taskReminderHourValue)
  if (
    !/^\d{1,2}$/.test(taskReminderHourValue) ||
    !Number.isInteger(taskReminderHour) ||
    taskReminderHour < 0 ||
    taskReminderHour > 23
  ) {
    throw new Error('TASK_REMINDER_HOUR must be an integer between 0 and 23.')
  }

  const smtpSettings = [
    ['SMTP_HOST', env.SMTP_HOST?.trim()],
    ['SMTP_PORT', env.SMTP_PORT?.trim()],
    ['SMTP_SECURE', env.SMTP_SECURE?.trim().toLowerCase()],
    ['SMTP_USER', env.SMTP_USER?.trim()],
    ['SMTP_PASS', env.SMTP_PASS],
    ['SMTP_FROM', env.SMTP_FROM?.trim()],
  ]
  const smtpConfigured = smtpSettings.some(
    ([, value]) => value !== undefined && value !== '',
  )
  let smtp = null

  if (smtpConfigured) {
    const missingSmtpSettings = smtpSettings
      .filter(([, value]) => value === undefined || value === '')
      .map(([name]) => name)
    if (missingSmtpSettings.length > 0) {
      throw new Error(
        `${missingSmtpSettings.join(', ')} must be set to configure SMTP.`,
      )
    }

    const smtpHost = env.SMTP_HOST.trim()
    const smtpPort = Number(env.SMTP_PORT)
    const smtpSecureValue = env.SMTP_SECURE.trim().toLowerCase()
    const smtpUser = env.SMTP_USER.trim()
    const smtpPass = env.SMTP_PASS
    const smtpFrom = env.SMTP_FROM.trim()

    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      throw new Error('SMTP_PORT must be an integer between 1 and 65535.')
    }
    if (!['true', 'false'].includes(smtpSecureValue)) {
      throw new Error('SMTP_SECURE must be true or false.')
    }
    smtp = {
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecureValue === 'true',
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom,
    }
  }

  return {
    clientOrigin,
    jwtSecret,
    mongoUri,
    nodeEnv: env.NODE_ENV || 'development',
    port,
    smtp,
    taskReminderHour,
  }
}
