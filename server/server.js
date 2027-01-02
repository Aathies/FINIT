import cors from 'cors'
import cookieParser from 'cookie-parser'
import dotenv from 'dotenv'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { connectDatabase } from './config/database.js'
import { readServerConfig } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { createAuthRouter } from './routes/auth.js'
import { createCalendarRouter } from './routes/calendar.js'
import { createFastAiRouter } from './routes/fastAi.js'
import { createGoalsRouter } from './routes/goals.js'
import healthRouter from './routes/health.js'
import { createRescheduleSuggestionsRouter } from './routes/rescheduleSuggestions.js'
import { createTaskChangesRouter } from './routes/taskChanges.js'
import { createTasksRouter } from './routes/tasks.js'
import { startTaskReminderScheduler } from './services/taskReminderScheduler.js'

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) })

export function createApp(config) {
  const app = express()

  if (config.nodeEnv === 'production') {
    app.set('trust proxy', 1)
  }

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, !origin || origin === config.clientOrigin)
      },
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '10kb' }))
  app.use(cookieParser())
  app.use('/api/health', healthRouter)
  app.use('/api/auth', createAuthRouter(config))
  app.use('/api/calendar', createCalendarRouter(config))
  app.use('/api/ai/generate-plan/fast', createFastAiRouter(config))
  app.use('/api/ai/generate-plan', createFastAiRouter(config))
  app.use(
    '/api/ai/reschedule-suggestions',
    createRescheduleSuggestionsRouter(config),
  )
  app.use('/api/ai/task-changes', createTaskChangesRouter(config))
  app.use('/api/goals', createGoalsRouter(config))
  app.use('/api/tasks', createTasksRouter(config))

  app.use((request, _response, next) => {
    const error = new Error(`Route not found: ${request.method} ${request.originalUrl}`)
    error.statusCode = 404
    next(error)
  })

  app.use(errorHandler)
  return app
}

async function startServer() {
  let config
  try {
    config = readServerConfig()
  } catch (error) {
    console.error(`FINIT API configuration error: ${error.message}`)
    process.exitCode = 1
    return
  }

  try {
    await connectDatabase(config.mongoUri)
  } catch (error) {
    const errorCode =
      error.code === undefined ? '' : `; code ${String(error.code)}`
    console.error(
      `MongoDB connection failed (${error.name || 'Error'}${errorCode}). Check the Atlas URI, database user, and network access list.`,
    )
    process.exitCode = 1
    return
  }

  const app = createApp(config)
  const server = app.listen(config.port, () => {
    console.log(`FINIT API listening on port ${config.port}; MongoDB is connected.`)
    startTaskReminderScheduler(config)
  })

  server.on('error', (error) => {
    console.error(`FINIT API could not listen (${error.code || error.name}).`)
    process.exitCode = 1
  })
}

startServer().catch((error) => {
  console.error(`FINIT API startup failed (${error.name || 'Error'}).`)
  process.exitCode = 1
})
