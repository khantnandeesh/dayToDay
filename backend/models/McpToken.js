import mongoose from 'mongoose';

/** Authorization codes, access tokens and refresh tokens. Only hashes are stored. */
const mcpTokenSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['code', 'access', 'refresh'], required: true },
  grant: { type: mongoose.Schema.Types.ObjectId, ref: 'McpGrant', required: true, index: true },
  redirectUri: String,
  codeChallenge: String,
  usedAt: Date,
  expiresAt: { type: Date, required: true },
});

mcpTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('McpToken', mcpTokenSchema);
