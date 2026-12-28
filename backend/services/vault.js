import crypto from 'node:crypto';
import User from '../models/User.js';
import VaultAccessLink from '../models/VaultAccessLink.js';
import VaultItem from '../models/VaultItem.js';
import VaultSettings from '../models/VaultSettings.js';
import { env } from '../config/env.js';
import { sendVaultCode } from '../config/email.js';
import { randomCode, randomToken, safeEqual, seal, sha256, unseal } from '../lib/crypto.js';
import { HttpError } from '../lib/http.js';
import { createLimiter } from '../lib/limiter.js';

// Same format the browser uses: base64(ciphertext + tag) with a hex IV.
export function encryptItem(data, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { encryptedData: body.toString('base64'), iv: iv.toString('hex') };
}

export function decryptItem({ encryptedData, iv }, key) {
  const data = Buffer.from(encryptedData, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString('utf8'));
}

export async function isVaultKey(userId, key) {
  const settings = await VaultSettings.findOne({ user: userId }).lean();
  if (!settings) throw new HttpError(404, 'Set up the vault first.');
  try {
    return decryptItem({ encryptedData: settings.verifier, iv: settings.verifierIv }, key).status === 'valid';
  } catch {
    return false;
  }
}

// --- One-time reveal links ---

const linkCodes = createLimiter({ max: 6, minutes: 30, message: 'Too many codes requested. Try again later.' });
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 3;

export async function createLink(userId, item, data, minutes) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  const link = await VaultAccessLink.create({
    user: userId,
    vaultItemId: item._id,
    title: seal(data.title, token, 'vault-link-title'),
    tokenHash: sha256(token),
    payload: seal({ title: data.title, type: item.type, fields: data.fields || [], notes: data.notes || '' }, token, 'vault-link'),
    expiresAt,
  });
  return { id: String(link._id), url: `${env.frontendUrl}/vault/access/${token}`, expiresAt };
}

async function findLink(token, extra = {}) {
  const link = await VaultAccessLink.findOne({
    tokenHash: sha256(token),
    usedAt: null,
    payload: { $type: 'string' },
    expiresAt: { $gt: new Date() },
    ...extra,
  });
  if (!link) throw new HttpError(410, 'This link has expired or was already used.');
  return link;
}

const linkTitle = (link, token) => (link.title ? unseal(link.title, token, 'vault-link-title') : 'Vault item');

export async function describeLink(token) {
  const link = await findLink(token);
  const user = await User.findById(link.user);
  return {
    title: linkTitle(link, token),
    expiresAt: link.expiresAt,
    sentTo: user.email.replace(/^(.).*(@.*)$/, '$1•••$2'),
  };
}

export async function sendLinkCode(token) {
  const link = await findLink(token);
  if (link.sends >= MAX_SENDS) throw new HttpError(429, 'No more codes for this link. Create a new one.');
  linkCodes.check(link.user);
  linkCodes.hit(link.user);
  const user = await User.findById(link.user);
  const code = randomCode();
  link.codeHash = sha256(`${token}:${code}`);
  link.codeExpiresAt = new Date(Date.now() + 10 * 60_000);
  link.sends += 1;
  await link.save();
  await sendVaultCode(user.email, code, linkTitle(link, token));
}

export async function openLink(token, code) {
  await findLink(token);
  const link = await VaultAccessLink.findOneAndUpdate(
    { tokenHash: sha256(token), usedAt: null, attempts: { $lt: MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!link) throw new HttpError(429, 'Too many wrong codes. This link is now closed.');
  if (!link.codeHash || link.codeExpiresAt < new Date() || !safeEqual(link.codeHash, sha256(`${token}:${code}`))) {
    throw new HttpError(400, 'That code is wrong or has expired.');
  }
  // Burn the link in the same step that claims it, and erase what it held.
  const claimed = await VaultAccessLink.findOneAndUpdate(
    { _id: link._id, usedAt: null },
    { usedAt: new Date(), $unset: { payload: 1, codeHash: 1 } }
  );
  if (!claimed) throw new HttpError(410, 'This link was already used.');
  return { user: link.user, item: unseal(claimed.payload, token, 'vault-link') };
}

export async function deleteVaultItem(userId, id) {
  const item = await VaultItem.findOneAndDelete({ _id: id, user: userId });
  if (!item) throw new HttpError(404, 'Item not found.');
  await VaultAccessLink.deleteMany({ vaultItemId: item._id });
}
