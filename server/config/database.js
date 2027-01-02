import mongoose from 'mongoose'
import Goal from '../models/Goal.js'
import EmailVerificationChallenge from '../models/EmailVerificationChallenge.js'
import IndividualTaskReminderDelivery from '../models/IndividualTaskReminderDelivery.js'
import Task from '../models/Task.js'
import TaskReminderDelivery from '../models/TaskReminderDelivery.js'
import User from '../models/User.js'

export async function connectDatabase(mongoUri) {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
  await Promise.all([
    User.init(),
    EmailVerificationChallenge.init(),
    IndividualTaskReminderDelivery.init(),
    Goal.init(),
    Task.init(),
    TaskReminderDelivery.init(),
  ])
}
