import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // SHA-256 of the cookie value. The value itself is never stored.
    token: { type: String, required: true, unique: true },
    version: { type: Number, default: 2 },
    deviceId: { type: String, required: true },
    deviceInfo: { deviceName: String, browser: String, os: String, deviceType: String, ip: String },
    lastActive: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Session', sessionSchema);
