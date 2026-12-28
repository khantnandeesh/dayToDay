import mongoose from 'mongoose';

/** One app connected to one account, with the permissions the user ticked. */
const mcpGrantSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientId: { type: String, required: true },
    clientName: { type: String, required: true },
    scopes: { type: [String], required: true },
    activatedAt: Date,
    lastUsed: Date,
    revokedAt: Date,
  },
  { timestamps: true }
);

export default mongoose.model('McpGrant', mcpGrantSchema);
