import { Router } from 'express'
import mongoose from 'mongoose'

const router = Router()

router.get('/', (_request, response) => {
  const databaseConnected = mongoose.connection.readyState === 1
  response.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    message: databaseConnected
      ? 'FINIT API and database are ready'
      : 'Database connection is unavailable',
    database: databaseConnected ? 'connected' : 'disconnected',
    environment: process.env.NODE_ENV || 'development',
  })
})

export default router
