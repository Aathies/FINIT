import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import { DEFAULT_TIMEZONE, getEffectiveTimezone } from '../utils/timezone.js'

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      unique: true,
    },
    profileImage: {
      type: String,
      default: null,
    },
    timezone: {
      type: String,
      trim: true,
      default: DEFAULT_TIMEZONE,
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    sessionVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
)

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.passwordHash)
}

const User = mongoose.models.User || mongoose.model('User', userSchema)

export function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    timezone: getEffectiveTimezone(user.timezone),
    isEmailVerified: user.isEmailVerified === true,
  }
}

export default User
