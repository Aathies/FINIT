import mongoose from 'mongoose'

const taskSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    goalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Goal',
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    dueDate: {
      type: String,
      default: null,
    },
    reminderTime: {
      type: String,
      match: /^(?:[01]\d|2[0-3]):[0-5]\d$/,
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'completed'],
      default: 'pending',
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    completedAt: {
      type: Date,
      default: null,
    },
    planRequestId: {
      type: String,
      default: null,
      select: false,
    },
    planTaskIndex: {
      type: Number,
      default: null,
      select: false,
    },
  },
  { timestamps: true },
)

taskSchema.index({ owner: 1, dueDate: 1, status: 1 })
taskSchema.index({ owner: 1, goalId: 1 })
taskSchema.index(
  { owner: 1, goalId: 1, planRequestId: 1, planTaskIndex: 1 },
  {
    unique: true,
    partialFilterExpression: { planRequestId: { $type: 'string' } },
  },
)

const Task = mongoose.models.Task || mongoose.model('Task', taskSchema)

export default Task
