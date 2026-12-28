import McpOAuthClient from '../models/McpOAuthClient.js';
import Session from '../models/Session.js';
import User from '../models/User.js';
import VaultAccessLink from '../models/VaultAccessLink.js';
import { sealOldEntries } from '../services/audit.js';
import { emailProvider } from './email.js';
import { env, isProduction } from './env.js';

/** Clean up what older versions left behind. Every step is safe to run on each start. */
export async function prepareData() {
  const [sessions, links, clients] = await Promise.all([
    // Old sessions stored the raw token.
    Session.deleteMany({ version: { $ne: 2 } }),
    // Old links stored vault items in plain text.
    VaultAccessLink.collection.deleteMany({ decryptedSnapshot: { $exists: true } }),
    // Sample apps whose secrets were published in the repository.
    McpOAuthClient.updateMany(
      { clientId: { $in: ['daytoday_mcp_cursor_ai_agent', 'daytoday_mcp_claude_desktop'] }, status: 'active' },
      { status: 'revoked' }
    ),
  ]);
  if (sessions.deletedCount || links.deletedCount || clients.modifiedCount) {
    console.log(`Cleaned up ${sessions.deletedCount} old sessions, ${links.deletedCount} old vault links, ${clients.modifiedCount} published app secrets`);
  }

  await sealOldEntries();

  if (isProduction) {
    if (!env.appSecret) console.warn('JWT_SECRET is missing or uses the published default. Authenticator apps are disabled until it is set.');
    if (!emailProvider()) console.warn('No email provider is configured, so sign-in codes cannot be sent. Set RESEND_API_KEY or EMAIL_USER and EMAIL_PASS.');
    return;
  }

  // A local account for development. Production accounts are never created automatically.
  if (process.env.NODE_ENV !== 'test' && !(await User.exists({}))) {
    await User.create({ name: 'Dev Admin', email: 'admin@example.com', password: 'local-dev-password', role: 'admin' });
    console.log('Created admin@example.com / local-dev-password. Sign-in codes are printed here.');
  }
}
