import mongoose from 'mongoose';

/** Short-lived, single-purpose secrets: a sign-in waiting for its second factor, or a password reset. */
const authTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ['login', 'reset'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    method: { type: String, enum: ['email', 'totp'] },
    codeHash: String,
    remember: Boolean,
    attempts: { type: Number, default: 0 },
    sends: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('AuthToken', authTokenSchema);
