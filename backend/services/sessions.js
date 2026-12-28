import Session from '../models/Session.js';
import McpGrant from '../models/McpGrant.js';
import McpToken from '../models/McpToken.js';
import User from '../models/User.js';
import { env, isProduction } from '../config/env.js';
import { sendNewDeviceAlert } from '../config/email.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { parseDeviceInfo } from '../utils/deviceParser.js';
import { closeVault } from './vaultAccess.js';

const HOUR = 3_600_000;
// The __Host- prefix makes browsers insist on Secure, no Domain and Path=/.
export const COOKIE = isProduction ? '__Host-daytoday' : 'daytoday';
const cookieOptions = { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/' };

export async function startSession(req, res, user, remember) {
  const token = randomToken();
  const hours = remember ? Math.min(24 * 30, env.maxSessionHours) : Math.min(24, env.maxSessionHours);
  const { deviceId, ...deviceInfo } = parseDeviceInfo(req);

  await Session.create({
    userId: user._id,
    token: sha256(token),
    deviceId,
    deviceInfo,
    expiresAt: new Date(Date.now() + hours * HOUR),
  });
  res.cookie(COOKIE, token, { ...cookieOptions, ...(remember && { maxAge: hours * HOUR }) });

  const known = await User.findById(user._id).select('+knownDevices');
  const isNewDevice = !known.knownDevices.includes(deviceId);
  await User.updateOne(
    { _id: user._id },
    {
      lastLogin: new Date(),
      ...(isNewDevice && { $push: { knownDevices: { $each: [deviceId], $slice: -30 } } }),
    }
  );
  if (isNewDevice) sendNewDeviceAlert(user.email, deviceInfo).catch(() => {});
}

export const clearSessionCookie = (res) => res.clearCookie(COOKIE, cookieOptions);

export async function findSession(token) {
  if (!token || typeof token !== 'string') return null;
  const session = await Session.findOne({ token: sha256(token), expiresAt: { $gt: new Date() } }).populate('userId');
  if (!session?.userId?.isActive) return null;
  if (Date.now() - session.lastActive > 5 * 60_000) {
    Session.updateOne({ _id: session._id }, { lastActive: new Date() }).catch(() => {});
  }
  return session;
}

export async function revokeGrants(filter) {
  const grants = await McpGrant.find({ ...filter, revokedAt: null }).select('_id');
  const ids = grants.map((grant) => grant._id);
  await McpGrant.updateMany({ _id: { $in: ids } }, { revokedAt: new Date() });
  await McpToken.deleteMany({ grant: { $in: ids } });
  return ids.length;
}

/** Used after a password reset or when an admin disables an account. */
export async function signOutEverywhere(userId) {
  closeVault(userId);
  await Promise.all([Session.deleteMany({ userId }), revokeGrants({ user: userId })]);
}
