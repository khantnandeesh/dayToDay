import mongoose from 'mongoose';

const mcpOAuthClientSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, unique: true },
    clientSecretHash: { type: String, select: false },
    clientName: { type: String, default: 'MCP client', maxlength: 100 },
    redirectUris: { type: [String], required: true },
    tokenEndpointAuthMethod: {
      type: String,
      enum: ['client_secret_basic', 'client_secret_post', 'none'],
      default: 'none',
    },
    status: { type: String, enum: ['active', 'revoked'], default: 'active' },
    lastUsed: Date,
  },
  { timestamps: true }
);

export default mongoose.model('McpOAuthClient', mcpOAuthClientSchema);
