import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import AuditLog from '../models/AuditLog.js';
import AuthToken from '../models/AuthToken.js';
import Session from '../models/Session.js';
import SystemSetting from '../models/SystemSetting.js';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { sendLoginCode, sendPasswordReset } from '../config/email.js';
import { keyedHash, randomCode, randomToken, safeEqual, seal, sha256, unseal } from '../lib/crypto.js';
import { HttpError, objectId, parse } from '../lib/http.js';
import { createLimiter } from '../lib/limiter.js';
import { generateSecret, otpauthUrl, verifyTotp } from '../lib/totp.js';
import { audit, auditMessage } from '../services/audit.js';
import { clearSessionCookie, signOutEverywhere, startSession } from '../services/sessions.js';

const CHALLENGE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const MAX_SENDS = 3;

// Earlier versions created accounts with these passwords and published them in this repository.
const PUBLISHED_PASSWORDS = ['Admin@123456', 'Password@123'];
// Compared against when an email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync(randomToken(), 12);

const loginFailures = createLimiter({ max: 8, minutes: 15 });
const codeFailures = createLimiter({ max: 15, minutes: 60 });
const codeEmails = createLimiter({ max: 8, minutes: 30, message: 'Too many codes requested. Try again later.' });
const resetEmails = createLimiter({ max: 3, minutes: 30 });
const passwordChecks = createLimiter({ max: 8, minutes: 15 });

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
const newPassword = z
  .string()
  .min(10, 'Use at least 10 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 characters')
  .refine((value) => !PUBLISHED_PASSWORDS.includes(value), 'Choose a different password')
  .refine((value) => new Set(value).size >= 5, 'Use more varied characters');
const anyPassword = z.string().min(1, 'Enter your password').max(200);

export const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
});

const usesTotp = (user) => Boolean(user.totp?.enabled);

/** Sensitive changes ask for the password again, so an unlocked browser is not enough. */
async function confirmPassword(req, password) {
  passwordChecks.check(req.user._id);
  const user = await User.findById(req.user._id).select('+password +totp');
  if (!(await user.comparePassword(password))) {
    passwordChecks.hit(user._id);
    throw new HttpError(400, 'That password is not right.', { field: 'password' });
  }
  return user;
}

async function sendChallengeCode(challenge, token, user) {
  codeEmails.check(user._id);
  codeEmails.hit(user._id);
  const code = randomCode();
  challenge.codeHash = sha256(`${token}:${code}`);
  challenge.sends += 1;
  await challenge.save();
  return sendLoginCode(user.email, code);
}

async function beginChallenge(user, remember) {
  const token = randomToken();
  const challenge = new AuthToken({
    tokenHash: sha256(token),
    purpose: 'login',
    user: user._id,
    method: usesTotp(user) ? 'totp' : 'email',
    remember,
    expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60_000),
  });
  if (challenge.method === 'email') return { challenge: token, method: 'email', emailed: await sendChallengeCode(challenge, token, user) };
  await challenge.save();
  return { challenge: token, method: 'totp' };
}

export async function getConfig(req, res) {
  res.json({ allowRegistration: await SystemSetting.get('allow_user_registration', true) });
}

export async function register(req, res) {
  const body = parse(z.object({ name: z.string().trim().min(1, 'Enter your name').max(100), email, password: newPassword }), req.body);
  if (!(await SystemSetting.get('allow_user_registration', true))) throw new HttpError(403, 'Registration is closed.');
  if (await User.exists({ email: body.email })) throw new HttpError(409, 'An account with that email already exists.');

  const user = await User.create(body);
  await audit('REGISTERED', { req, user });
  res.status(201).json(await beginChallenge(user, false));
}

export async function login(req, res) {
  const body = parse(z.object({ email, password: anyPassword, remember: z.boolean().default(false) }), req.body);
  loginFailures.check(body.email);

  const user = await User.findOne({ email: body.email }).select('+password +totp');
  const matches = await bcrypt.compare(body.password, user?.password || DUMMY_HASH);
  if (!user || !matches) {
    loginFailures.hit(body.email);
    if (user) await audit('LOGIN_FAILED', { req, user, level: 'WARN' });
    throw new HttpError(401, 'Wrong email or password.');
  }
  if (!user.isActive) throw new HttpError(403, 'This account is disabled.');
  if (PUBLISHED_PASSWORDS.includes(body.password)) {
    await audit('LOGIN_BLOCKED', { req, user, level: 'WARN', message: 'Published default password' });
    throw new HttpError(403, 'This account still uses a default password that was made public. Reset it to continue.', { reset: true });
  }
  loginFailures.reset(body.email);
  // Older accounts were hashed with a lower cost. This is the only moment the password is known.
  if (bcrypt.getRounds(user.password) < 12) {
    await User.updateOne({ _id: user._id }, { password: await bcrypt.hash(body.password, 12) }).catch(() => {});
  }

  if (user.role === 'admin' || user.twoFactorEnabled || usesTotp(user)) {
    return res.json(await beginChallenge(user, body.remember));
  }
  await startSession(req, res, user, body.remember);
  await audit('LOGIN', { req, user });
  return res.json({ user: publicUser(user) });
}

const challengeFilter = (token) => ({ tokenHash: sha256(token), purpose: 'login', expiresAt: { $gt: new Date() } });

const recoveryHash = (code) => keyedHash(`recovery:${code}`, env.appSecret);

async function useRecoveryCode(user, code) {
  const plain = code.toLowerCase().replace(/[^a-z0-9]/g, '');
  const hashes = [recoveryHash(plain), sha256(plain)]; // codes made before hashes were keyed still work
  const result = await User.updateOne(
    { _id: user._id, 'totp.recoveryCodes': { $in: hashes } },
    { $pull: { 'totp.recoveryCodes': { $in: hashes } } }
  );
  return result.modifiedCount === 1;
}

async function checkTotp(user, code) {
  if (!env.appSecret) throw new HttpError(503, 'JWT_SECRET is missing on the server, so authenticator codes cannot be checked.');
  const step = verifyTotp(unseal(user.totp.secret, env.appSecret, 'totp'), code, user.totp.lastStep);
  if (!step) return false;
  // The condition stops the same code from being used twice at the same moment.
  const result = await User.updateOne({ _id: user._id, 'totp.lastStep': { $lt: step } }, { 'totp.lastStep': step });
  return result.modifiedCount === 1;
}

export async function verifyLogin(req, res) {
  const { challenge: token, code } = parse(
    z.object({ challenge: z.string().max(100), code: z.string().trim().min(6, 'Enter the code').max(20) }),
    req.body
  );
  const expired = new HttpError(410, 'This sign-in expired. Start again.', { expired: true });

  // Count the attempt before checking it, so parallel guesses cannot slip through.
  const challenge = await AuthToken.findOneAndUpdate(
    { ...challengeFilter(token), attempts: { $lt: MAX_CODE_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!challenge) throw expired;
  codeFailures.check(challenge.user);

  const user = await User.findById(challenge.user).select('+totp');
  if (!user?.isActive) throw expired;

  let method = challenge.method;
  let valid;
  if (method === 'email') {
    valid = safeEqual(challenge.codeHash, sha256(`${token}:${code}`));
  } else if (/^\d{6}$/.test(code)) {
    valid = await checkTotp(user, code);
  } else {
    valid = await useRecoveryCode(user, code);
    method = 'recovery code';
  }
  if (!valid) {
    codeFailures.hit(user._id);
    await audit('CODE_FAILED', { req, user, level: 'WARN' });
    throw new HttpError(400, 'That code is not right.');
  }

  const { deletedCount } = await AuthToken.deleteOne({ _id: challenge._id });
  if (!deletedCount) throw expired;
  codeFailures.reset(user._id);
  await startSession(req, res, user, challenge.remember);
  await audit('LOGIN', { req, user, message: `Verified by ${method}` });
  res.json({ user: publicUser(user) });
}

export async function resendCode(req, res) {
  const { challenge: token } = parse(z.object({ challenge: z.string().max(100) }), req.body);
  // A new code keeps the attempt count, so asking again does not buy more guesses.
  const challenge = await AuthToken.findOne({ ...challengeFilter(token), method: 'email' }).populate('user');
  if (!challenge?.user) throw new HttpError(410, 'This sign-in expired. Start again.', { expired: true });
  if (challenge.sends >= MAX_SENDS) throw new HttpError(429, 'No more codes for this sign-in. Start again.');
  res.json({ emailed: await sendChallengeCode(challenge, token, challenge.user) });
}

export async function forgotPassword(req, res) {
  const body = parse(z.object({ email }), req.body);
  resetEmails.check(body.email);
  resetEmails.hit(body.email);

  const user = await User.findOne({ email: body.email, isActive: true });
  // Same answer either way, without waiting, so this cannot be used to look up accounts.
  res.json({ ok: true });
  if (user) await issueReset(user).then(sendTo(user)).catch(() => {});
}

const sendTo = (user) => (token) => sendPasswordReset(user.email, token);

export async function issueReset(user) {
  const token = randomToken();
  await AuthToken.deleteMany({ user: user._id, purpose: 'reset' });
  await AuthToken.create({
    tokenHash: sha256(token),
    purpose: 'reset',
    user: user._id,
    expiresAt: new Date(Date.now() + 30 * 60_000),
  });
  return token;
}

export async function resetPassword(req, res) {
  const { token, password } = parse(z.object({ token: z.string().max(100), password: newPassword }), req.body);
  const reset = await AuthToken.findOneAndDelete({ tokenHash: sha256(token), purpose: 'reset', expiresAt: { $gt: new Date() } });
  const user = reset && (await User.findById(reset.user));
  if (!user) throw new HttpError(410, 'This link has expired or was already used. Ask for a new one.');

  user.password = password;
  user.passwordChangedAt = new Date();
  await user.save();
  await AuthToken.deleteMany({ user: user._id });
  await signOutEverywhere(user._id);
  loginFailures.reset(user.email);
  await audit('PASSWORD_RESET', { req, user });
  res.json({ ok: true });
}

export async function me(req, res) {
  const user = await User.findById(req.user._id).select('+totp');
  res.json({
    user: {
      ...publicUser(user),
      twoFactor: usesTotp(user) ? 'totp' : user.role === 'admin' || user.twoFactorEnabled ? 'email' : 'off',
      recoveryCodesLeft: usesTotp(user) ? user.totp.recoveryCodes.length : undefined,
    },
  });
}

export async function updateMe(req, res) {
  const { name } = parse(z.object({ name: z.string().trim().min(1, 'Enter your name').max(100) }), req.body);
  req.user.name = name;
  await req.user.save();
  res.json({ user: publicUser(req.user) });
}

export async function logout(req, res) {
  await Session.deleteOne({ _id: req.session._id });
  clearSessionCookie(res);
  res.json({ ok: true });
}

export async function changePassword(req, res) {
  const { password, next } = parse(z.object({ password: anyPassword, next: newPassword }), req.body);
  const user = await confirmPassword(req, password);
  user.password = next;
  user.passwordChangedAt = new Date();
  await user.save();
  await Session.deleteMany({ userId: user._id, _id: { $ne: req.session._id } });
  await audit('PASSWORD_CHANGED', { req, user });
  res.json({ ok: true });
}

export async function listSessions(req, res) {
  const sessions = await Session.find({ userId: req.user._id }).sort({ lastActive: -1 }).lean();
  res.json({
    sessions: sessions.map((session) => ({
      id: session._id,
      ...session.deviceInfo,
      createdAt: session.createdAt,
      lastActive: session.lastActive,
      current: session._id.equals(req.session._id),
    })),
  });
}

export async function revokeSession(req, res) {
  await Session.deleteOne({ _id: parse(objectId, req.params.id), userId: req.user._id });
  await audit('SESSION_REVOKED', { req, user: req.user });
  res.json({ ok: true });
}

export async function revokeOtherSessions(req, res) {
  const { deletedCount } = await Session.deleteMany({ userId: req.user._id, _id: { $ne: req.session._id } });
  await audit('SESSION_REVOKED', { req, user: req.user, message: `${deletedCount} other sessions` });
  res.json({ revoked: deletedCount });
}

export async function activity(req, res) {
  const events = await AuditLog.find({ userId: req.user._id }).sort({ timestamp: -1 }).limit(20).lean();
  res.json({
    events: events.map((entry) => {
      const { _id: id, event, timestamp, ip, device, app, level } = entry;
      return { id, event, timestamp, ip, device, level, message: [app, auditMessage(entry)].filter(Boolean).join(': ') };
    }),
  });
}

// --- Two-factor settings ---

const newRecoveryCodes = () =>
  Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
const hashRecoveryCodes = (codes) => codes.map((code) => recoveryHash(code.replace('-', '')));

export async function setupTotp(req, res) {
  const { password } = parse(z.object({ password: anyPassword }), req.body);
  if (!env.appSecret) throw new HttpError(503, 'Set JWT_SECRET on the server to use an authenticator app.');
  const user = await confirmPassword(req, password);
  if (usesTotp(user)) throw new HttpError(409, 'An authenticator app is already set up. Remove it first.');

  const secret = generateSecret();
  user.totp = { secret: seal(secret, env.appSecret, 'totp'), enabled: false, lastStep: 0, recoveryCodes: [] };
  await user.save();
  res.json({ secret, qr: await QRCode.toDataURL(otpauthUrl(secret, user.email), { margin: 1, width: 220 }) });
}

export async function enableTotp(req, res) {
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }), req.body);
  codeFailures.check(req.user._id);
  const user = await User.findById(req.user._id).select('+totp');
  if (!user.totp?.secret || user.totp.enabled) throw new HttpError(409, 'Start the setup again.');
  if (!(await checkTotp(user, code))) {
    codeFailures.hit(user._id);
    throw new HttpError(400, 'That code is not right. Check the time on your phone and try again.');
  }
  const codes = newRecoveryCodes();
  await User.updateOne({ _id: user._id }, { 'totp.enabled': true, 'totp.recoveryCodes': hashRecoveryCodes(codes) });
  await audit('AUTHENTICATOR_ADDED', { req, user });
  res.json({ recoveryCodes: codes });
}

export async function disableTotp(req, res) {
  const { password } = parse(z.object({ password: anyPassword }), req.body);
  const user = await confirmPassword(req, password);
  user.totp = undefined;
  user.twoFactorEnabled = true; // Falls back to codes by email, not to no second step.
  await user.save();
  await audit('AUTHENTICATOR_REMOVED', { req, user, level: 'WARN' });
  res.json({ ok: true });
}

export async function regenerateRecoveryCodes(req, res) {
  const { password } = parse(z.object({ password: anyPassword }), req.body);
  const user = await confirmPassword(req, password);
  if (!usesTotp(user)) throw new HttpError(409, 'Set up an authenticator app first.');
  const codes = newRecoveryCodes();
  user.totp.recoveryCodes = hashRecoveryCodes(codes);
  await user.save();
  await audit('RECOVERY_CODES_REPLACED', { req, user });
  res.json({ recoveryCodes: codes });
}

export async function setEmailCodes(req, res) {
  const { password, enabled } = parse(z.object({ password: anyPassword, enabled: z.boolean() }), req.body);
  const user = await confirmPassword(req, password);
  if (!enabled && user.role === 'admin') throw new HttpError(403, 'Admins always need a second step.');
  user.twoFactorEnabled = enabled;
  await user.save();
  await audit(enabled ? 'EMAIL_CODES_ON' : 'EMAIL_CODES_OFF', { req, user, level: enabled ? 'INFO' : 'WARN' });
  res.json({ ok: true });
}
