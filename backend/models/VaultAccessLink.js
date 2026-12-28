import mongoose from 'mongoose';

/** A one-time link that reveals a single vault item after an emailed code. */
const vaultAccessLinkSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vaultItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'VaultItem' },
    // Both are encrypted with a key derived from the link itself, so the database alone cannot open them.
    title: String,
    tokenHash: { type: String, required: true, index: true },
    payload: String,
    codeHash: String,
    codeExpiresAt: Date,
    attempts: { type: Number, default: 0 },
    sends: { type: Number, default: 0 },
    usedAt: Date,
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

vaultAccessLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('VaultAccessLink', vaultAccessLinkSchema);
