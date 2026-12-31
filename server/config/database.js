import mongoose from 'mongoose'
import Goal from '../models/Goal.js'
import Task from '../models/Task.js'
import User from '../models/User.js'

export async function connectDatabase(mongoUri) {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
  await Promise.all([User.init(), Goal.init(), Task.init()])
}
