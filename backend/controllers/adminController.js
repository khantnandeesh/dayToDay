import mongoose from 'mongoose';
import { z } from 'zod';
import AuditLog from '../models/AuditLog.js';
import AuthToken from '../models/AuthToken.js';
import DriveFile from '../models/DriveFile.js';
import HouseState from '../models/HouseState.js';
import McpGrant from '../models/McpGrant.js';
import McpOAuthClient from '../models/McpOAuthClient.js';
import Session from '../models/Session.js';
import ScreenLink from '../models/ScreenLink.js';
import SystemSetting from '../models/SystemSetting.js';
import User from '../models/User.js';
import VaultAccessLink from '../models/VaultAccessLink.js';
import VaultItem from '../models/VaultItem.js';
import VaultSettings from '../models/VaultSettings.js';
import { env } from '../config/env.js';
import { emailProvider, sendPasswordReset } from '../config/email.js';
import { HttpError, escapeRegExp, objectId, parse } from '../lib/http.js';
import { audit } from '../services/audit.js';
import { destroyAll } from '../services/drive.js';
import { revokeGrants, signOutEverywhere } from '../services/sessions.js';
import { storageReady } from '../services/storage.js';
import { issueReset } from './authController.js';

const listQuery = z.object({
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const PAGE = 25;
const live = () => ({ expiresAt: { $gt: new Date() } });

async function page(model, filter, { sort, current, populate }) {
  const query = model.find(filter).sort(sort).skip((current - 1) * PAGE).limit(PAGE);
  if (populate) query.populate(populate);
  const [rows, total] = await Promise.all([query.lean(), model.countDocuments(filter)]);
  return { rows, total, page: current, pages: Math.max(1, Math.ceil(total / PAGE)) };
}

export async function overview(req, res) {
  const [users, sessions, apps, files, storage, vaultItems, warnings, allowRegistration] = await Promise.all([
    User.countDocuments(),
    Session.countDocuments(live()),
    McpGrant.countDocuments({ revokedAt: null, activatedAt: { $ne: null } }),
    DriveFile.countDocuments(),
    DriveFile.aggregate([{ $group: { _id: null, bytes: { $sum: '$size' } } }]),
    VaultItem.countDocuments(),
    AuditLog.find({ level: { $ne: 'INFO' } }).sort({ timestamp: -1 }).limit(6).lean(),
    SystemSetting.get('allow_user_registration', true),
  ]);
  res.json({
    counts: { users, sessions, apps, files, vaultItems, storage: storage[0]?.bytes || 0 },
    system: {
      database: mongoose.connection.readyState === 1,
      email: emailProvider(),
      storage: storageReady,
      secret: Boolean(env.appSecret),
      uptime: Math.floor(process.uptime()),
    },
    allowRegistration,
    warnings,
  });
}

export async function setRegistration(req, res) {
  const { allowed } = parse(z.object({ allowed: z.boolean() }), req.body);
  await SystemSetting.set('allow_user_registration', allowed, req.user.email);
  await audit(allowed ? 'REGISTRATION_OPENED' : 'REGISTRATION_CLOSED', { req, user: req.user });
  res.json({ ok: true });
}

export async function users(req, res) {
  const { q, page: current } = parse(listQuery, req.query);
  const match = new RegExp(escapeRegExp(q), 'i');
  const result = await page(User, q ? { $or: [{ name: match }, { email: match }] } : {}, { sort: { createdAt: -1 }, current });
  const withTotp = new Set((await User.find({ _id: { $in: result.rows.map((u) => u._id) }, 'totp.enabled': true }).select('_id')).map((u) => String(u._id)));
  res.json({
    ...result,
    rows: result.rows.map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      lastLogin: user.lastLogin,
      createdAt: user.createdAt,
      twoFactor: withTotp.has(String(user._id)) ? 'totp' : user.role === 'admin' || user.twoFactorEnabled ? 'email' : 'off',
    })),
  });
}

async function otherUser(req) {
  const user = await User.findById(parse(objectId, req.params.id));
  if (!user) throw new HttpError(404, 'User not found.');
  // Admins change their own account in Settings. This also means the last admin cannot remove themselves.
  if (user._id.equals(req.user._id)) throw new HttpError(400, 'You cannot do this to your own account.');
  return user;
}

export async function updateUser(req, res) {
  const change = parse(
    z.object({ role: z.enum(['user', 'admin']).optional(), isActive: z.boolean().optional(), resetTwoFactor: z.literal(true).optional() }),
    req.body
  );
  const user = await otherUser(req);
  if (change.role) user.role = change.role;
  if (change.isActive !== undefined) user.isActive = change.isActive;
  if (change.resetTwoFactor) {
    user.totp = undefined;
    user.twoFactorEnabled = true;
  }
  await user.save();
  if (change.isActive === false || change.resetTwoFactor || change.role) await signOutEverywhere(user._id);
  await audit('USER_UPDATED', { req, user: req.user, level: 'WARN', message: `${user.email}: ${JSON.stringify(change)}` });
  res.json({ ok: true });
}

export async function resetUserPassword(req, res) {
  const user = await otherUser(req);
  await sendPasswordReset(user.email, await issueReset(user));
  await audit('PASSWORD_RESET_SENT', { req, user: req.user, message: user.email });
  res.json({ ok: true });
}

export async function deleteUser(req, res) {
  const user = await otherUser(req);
  // Cut off access first, then remove data, then the account, so a failure part-way is safe to retry.
  user.isActive = false;
  await user.save();
  await signOutEverywhere(user._id);
  await destroyAll(user._id);
  await Promise.all([
    VaultItem.deleteMany({ user: user._id }),
    VaultSettings.deleteMany({ user: user._id }),
    VaultAccessLink.deleteMany({ user: user._id }),
    HouseState.deleteMany({ user: user._id }),
    AuthToken.deleteMany({ user: user._id }),
    ScreenLink.deleteMany({ user: user._id }),
    McpGrant.deleteMany({ user: user._id }),
  ]);
  await user.deleteOne();
  await audit('USER_DELETED', { req, user: req.user, level: 'WARN', message: user.email });
  res.json({ ok: true });
}

export async function sessions(req, res) {
  const { page: current } = parse(listQuery, req.query);
  const result = await page(Session, live(), { sort: { lastActive: -1 }, current, populate: { path: 'userId', select: 'name email' } });
  res.json({
    ...result,
    rows: result.rows.map((session) => ({
      id: session._id,
      user: session.userId?.email,
      ...session.deviceInfo,
      lastActive: session.lastActive,
      current: session._id.equals(req.session._id),
    })),
  });
}

export async function revokeSession(req, res) {
  await Session.deleteOne({ _id: parse(objectId, req.params.id) });
  await audit('SESSION_REVOKED', { req, user: req.user, message: 'By an admin' });
  res.json({ ok: true });
}

export async function apps(req, res) {
  const { page: current } = parse(listQuery, req.query);
  const result = await page(McpOAuthClient, {}, { sort: { createdAt: -1 }, current });
  const counts = await McpGrant.aggregate([
    { $match: { clientId: { $in: result.rows.map((row) => row.clientId) }, revokedAt: null, activatedAt: { $ne: null } } },
    { $group: { _id: '$clientId', count: { $sum: 1 } } },
  ]);
  const byClient = Object.fromEntries(counts.map((row) => [row._id, row.count]));
  res.json({
    ...result,
    rows: result.rows.map((client) => ({
      id: client._id,
      name: client.clientName,
      redirectUris: client.redirectUris,
      status: client.status,
      connections: byClient[client.clientId] || 0,
      lastUsed: client.lastUsed,
      createdAt: client.createdAt,
    })),
  });
}

export async function updateApp(req, res) {
  const { status } = parse(z.object({ status: z.enum(['active', 'revoked']) }), req.body);
  const client = await McpOAuthClient.findByIdAndUpdate(parse(objectId, req.params.id), { status });
  if (!client) throw new HttpError(404, 'App not found.');
  if (status === 'revoked') await revokeGrants({ clientId: client.clientId });
  await audit(status === 'revoked' ? 'APP_BLOCKED' : 'APP_ALLOWED', { req, user: req.user, message: client.clientName });
  res.json({ ok: true });
}

export async function deleteApp(req, res) {
  const client = await McpOAuthClient.findByIdAndDelete(parse(objectId, req.params.id));
  if (!client) throw new HttpError(404, 'App not found.');
  await revokeGrants({ clientId: client.clientId });
  await audit('APP_DELETED', { req, user: req.user, message: client.clientName });
  res.json({ ok: true });
}

export async function logs(req, res) {
  const { q, page: current } = parse(listQuery, req.query);
  const match = new RegExp(escapeRegExp(q), 'i');
  const filter = q ? { $or: [{ event: match }, { user: match }, { ip: match }, { message: match }] } : {};
  const result = await page(AuditLog, filter, { sort: { timestamp: -1 }, current });
  res.json({ ...result, rows: result.rows.map(({ _id, sealed: _sealed, ...row }) => ({ id: _id, ...row })) });
}
