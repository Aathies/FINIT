import mongoose from 'mongoose'

const individualTaskReminderDeliverySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
    },
    scheduledLocalDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    scheduledTime: {
      type: String,
      required: true,
      match: /^(?:[01]\d|2[0-3]):[0-5]\d$/,
    },
    status: {
      type: String,
      enum: ['processing', 'sent', 'failed', 'cancelled'],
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

individualTaskReminderDeliverySchema.index(
  { userId: 1, taskId: 1, scheduledLocalDate: 1, scheduledTime: 1 },
  { unique: true },
)

individualTaskReminderDeliverySchema.index({
  userId: 1,
  scheduledLocalDate: 1,
  status: 1,
  nextAttemptAt: 1,
})

const IndividualTaskReminderDelivery =
  mongoose.models.IndividualTaskReminderDelivery ||
  mongoose.model(
    'IndividualTaskReminderDelivery',
    individualTaskReminderDeliverySchema,
  )

export default IndividualTaskReminderDelivery
