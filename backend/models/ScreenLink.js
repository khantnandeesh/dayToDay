import mongoose from 'mongoose';

/** A TV or other large screen waiting for someone to let it in with their phone. Lives for two minutes and works once. */
const screenLinkSchema = new mongoose.Schema({
  secretHash: { type: String, required: true, unique: true }, // known to the screen only
  codeHash: { type: String, required: true, unique: true }, // what the QR code carries
  number: { type: Number, required: true }, // shown on the screen once the code was scanned
  choices: { type: [Number], required: true }, // what the phone offers to pick from
  device: { browser: String, os: String, deviceName: String, deviceType: String, ip: String },
  state: { type: String, enum: ['waiting', 'scanned', 'approved', 'refused'], default: 'waiting' },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  remember: Boolean,
  expiresAt: { type: Date, required: true },
});

screenLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('ScreenLink', screenLinkSchema);
