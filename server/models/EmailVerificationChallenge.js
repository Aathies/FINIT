import mongoose from 'mongoose'

const emailVerificationChallengeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
      expires: 0,
    },
    resendAvailableAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
)

const EmailVerificationChallenge =
  mongoose.models.EmailVerificationChallenge ||
  mongoose.model('EmailVerificationChallenge', emailVerificationChallengeSchema)

export default EmailVerificationChallenge
