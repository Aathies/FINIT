import mongoose from 'mongoose'

const taskReminderDeliverySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    localDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    status: {
      type: String,
      enum: ['processing', 'sent', 'failed'],
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    nextAttemptAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    lastErrorCode: {
      type: String,
      maxlength: 64,
      default: null,
    },
  },
  { timestamps: true },
)

taskReminderDeliverySchema.index(
  { userId: 1, localDate: 1 },
  { unique: true },
)

const TaskReminderDelivery =
  mongoose.models.TaskReminderDelivery ||
  mongoose.model('TaskReminderDelivery', taskReminderDeliverySchema)

export default TaskReminderDelivery
