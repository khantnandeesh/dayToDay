import { env } from '../config/env.js';
import { seal, unseal } from '../lib/crypto.js';
import AuditLog from '../models/AuditLog.js';
import { parseDeviceInfo } from '../utils/deviceParser.js';

/** Vault item titles never reach the database in readable form. */
const messageFields = (event, message) => {
  if (!event.startsWith('VAULT_') || !message) return { message };
  return { sealed: env.appSecret ? seal(message, env.appSecret, 'audit') : undefined };
};

/** The message of an entry, for the account it belongs to. */
export function auditMessage(entry) {
  if (!entry.sealed) return entry.message;
  try {
    return unseal(entry.sealed, env.appSecret, 'audit');
  } catch {
    return '';
  }
}

/** Encrypt titles that earlier versions logged in plain text. */
export async function sealOldEntries() {
  if (!env.appSecret) return;
  for await (const entry of AuditLog.find({ event: /^VAULT_/, message: { $nin: [null, ''] } }).lean()) {
    await AuditLog.updateOne({ _id: entry._id }, { $set: messageFields(entry.event, entry.message), $unset: { message: 1 } });
  }
}

/** Record a security event. Never pass passwords, codes or tokens in the message. */
export async function audit(event, { req, user, app, level = 'INFO', message = '' } = {}) {
  const device = req ? parseDeviceInfo(req) : null;
  await AuditLog.create({
    event,
    level,
    userId: user?._id,
    user: user?.email,
    app,
    ip: device?.ip,
    device: device ? `${device.browser} on ${device.os}` : undefined,
    ...messageFields(event, String(message).slice(0, 300)),
  }).catch((error) => console.error('Audit log failed:', error.message));
}
