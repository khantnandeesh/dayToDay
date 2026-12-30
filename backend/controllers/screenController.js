import crypto from 'node:crypto';
import { z } from 'zod';
import ScreenLink from '../models/ScreenLink.js';
import User from '../models/User.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { HttpError, parse } from '../lib/http.js';
import { audit } from '../services/audit.js';
import { startSession } from '../services/sessions.js';
import { parseDeviceInfo } from '../utils/deviceParser.js';

/**
 * Signing in a TV with a phone. The screen shows a QR code, a signed-in phone scans it, and the person taps the number
 * they see on the screen. The number keeps someone from letting in a screen that is not the one in front of them.
 */
const SECONDS = 120;
const token = z.string().min(10).max(100);
const code = z.object({ code: token });
const gone = () => new HttpError(410, 'This code is too old. Scan the new one on the screen.');
const alive = () => ({ expiresAt: { $gt: new Date() } });

/** The number to look for, among two others that cannot be mistaken for it. */
function numbers() {
  const picked = new Set();
  while (picked.size < 3) picked.add(crypto.randomInt(10, 100));
  const [number, ...others] = picked;
  const choices = [...others];
  choices.splice(crypto.randomInt(0, 3), 0, number);
  return { number, choices };
}

/** Only ever used to warn. Addresses of a different kind cannot be compared, so they say nothing. */
function elsewhere(one = '', other = '') {
  const [a, b] = [one, other].map((ip) => (ip.includes(':') ? { kind: 6, net: ip.split(':').slice(0, 4).join(':') } : { kind: 4, net: ip }));
  return a.kind === b.kind && a.net !== b.net;
}

export async function show(req, res) {
  const [secret, scan] = [randomToken(), crypto.randomBytes(16).toString('base64url')];
  const { deviceId: _, ...device } = parseDeviceInfo(req);
  await ScreenLink.create({ secretHash: sha256(secret), codeHash: sha256(scan), device, ...numbers(), expiresAt: new Date(Date.now() + SECONDS * 1000) });
  res.status(201).json({ secret, code: scan, seconds: SECONDS });
}

/** Asked by the screen every few seconds. Signs it in as soon as the phone said yes. */
export async function wait(req, res) {
  const { secret } = parse(z.object({ secret: token }), req.body);
  const link = await ScreenLink.findOne({ secretHash: sha256(secret), ...alive() });
  if (!link) return res.json({ state: 'expired' });
  if (link.state === 'waiting') return res.json({ state: 'waiting' });
  if (link.state === 'scanned') return res.json({ state: 'scanned', number: link.number });

  const { deletedCount } = await ScreenLink.deleteOne({ _id: link._id });
  if (!deletedCount) return res.json({ state: 'expired' });
  const user = link.state === 'approved' && (await User.findById(link.user));
  if (!user?.isActive) return res.json({ state: 'refused' });
  await startSession(req, res, user, Boolean(link.remember));
  await audit('LOGIN', { req, user, message: 'Let in with a QR code' });
  return res.json({ state: 'in' });
}

/** The phone opened the code: which screen is this, and which number does it show? */
export async function look(req, res) {
  const body = parse(code, req.body);
  const link = await ScreenLink.findOneAndUpdate(
    { codeHash: sha256(body.code), state: { $in: ['waiting', 'scanned'] }, ...alive() },
    { state: 'scanned' },
    { returnDocument: 'after' }
  );
  if (!link) throw gone();
  const { browser, os, deviceName, deviceType, ip } = link.device;
  res.json({ screen: { browser, os, deviceName, deviceType }, choices: link.choices, elsewhere: elsewhere(ip, parseDeviceInfo(req).ip) });
}

/** Yes comes with the number. A wrong one, or none, turns the screen away for good. */
export async function answer(req, res) {
  const body = parse(z.object({ code: token, number: z.number().int().nullable(), remember: z.boolean().default(false) }), req.body);
  const filter = { codeHash: sha256(body.code), state: 'scanned', ...alive() };
  const link = await ScreenLink.findOne(filter);
  if (!link) throw gone();
  const right = body.number === link.number;
  const { modifiedCount } = await ScreenLink.updateOne(filter, { state: right ? 'approved' : 'refused', user: req.user._id, remember: body.remember, expiresAt: new Date(Date.now() + 60_000) });
  if (!modifiedCount) throw gone();
  if (body.number !== null && !right) {
    await audit('SCREEN_REFUSED', { req, user: req.user, level: 'WARN', message: 'Wrong number for a QR sign-in' });
    throw new HttpError(400, 'That is not the number on the screen, so it was not let in. Scan the new code to try again.');
  }
  res.json({ ok: true });
}
