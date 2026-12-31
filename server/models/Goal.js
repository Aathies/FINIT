import mongoose from 'mongoose'

const goalSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    startDate: {
      type: String,
      default: null,
    },
    targetDate: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'archived'],
      default: 'active',
    },
  },
  { timestamps: true },
)

goalSchema.index({ owner: 1, status: 1, updatedAt: -1 })

const Goal = mongoose.models.Goal || mongoose.model('Goal', goalSchema)

export default Goal
