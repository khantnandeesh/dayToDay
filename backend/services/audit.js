import AuditLog from '../models/AuditLog.js';
import { parseDeviceInfo } from '../utils/deviceParser.js';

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
    message: String(message).slice(0, 300),
  }).catch((error) => console.error('Audit log failed:', error.message));
}
