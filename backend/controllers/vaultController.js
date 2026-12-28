import { z } from 'zod';
import VaultItem from '../models/VaultItem.js';
import VaultSettings from '../models/VaultSettings.js';
import { HttpError, objectId, parse } from '../lib/http.js';
import { createLimiter } from '../lib/limiter.js';
import { audit } from '../services/audit.js';
import { closeVault, getOpenVault, openVault } from '../services/vaultAccess.js';
import { offerKey, receiveKey } from '../services/vaultKeyExchange.js';
import { deleteVaultItem, describeLink, isVaultKey, openLink, sendLinkCode } from '../services/vault.js';

// The server only ever sees ciphertext here. The master password never leaves the browser.
const ciphertext = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Expected encrypted data').max(700_000);
const iv = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid IV');
const keyFailures = createLimiter({ max: 10, minutes: 15 });

const itemView = (item) => ({
  id: item._id,
  type: item.type,
  encryptedData: item.encryptedData,
  iv: item.iv,
  isFavorite: item.isFavorite,
  updatedAt: item.updatedAt,
});

export async function getVault(req, res) {
  const settings = await VaultSettings.findOne({ user: req.user._id }).lean();
  if (!settings) return res.json({ initialized: false });
  const items = await VaultItem.find({ user: req.user._id }).sort({ updatedAt: -1 }).lean();
  return res.json({
    initialized: true,
    salt: settings.salt,
    verifier: settings.verifier,
    verifierIv: settings.verifierIv,
    customTemplates: settings.customTemplates || [],
    items: items.map(itemView),
  });
}

export async function initVault(req, res) {
  const body = parse(z.object({ salt: z.string().regex(/^[a-f\d]{32,64}$/i), verifier: ciphertext, verifierIv: iv }), req.body);
  if (await VaultSettings.exists({ user: req.user._id })) throw new HttpError(409, 'The vault is already set up.');
  await VaultSettings.create({ user: req.user._id, ...body });
  await audit('VAULT_CREATED', { req, user: req.user });
  res.status(201).json({ ok: true });
}

export async function saveItem(req, res) {
  const { id, ...data } = parse(
    z.object({
      id: objectId.optional(),
      type: z.string().min(1).max(60).default('custom'),
      encryptedData: ciphertext,
      iv,
      isFavorite: z.boolean().default(false),
    }),
    req.body
  );
  const item = id
    ? await VaultItem.findOneAndUpdate({ _id: id, user: req.user._id }, data, { returnDocument: 'after' })
    : await VaultItem.create({ ...data, user: req.user._id });
  if (!item) throw new HttpError(404, 'Item not found.');
  res.json({ item: itemView(item) });
}

export async function deleteItem(req, res) {
  await deleteVaultItem(req.user._id, parse(objectId, req.params.id));
  res.json({ ok: true });
}

export async function createTemplate(req, res) {
  const template = parse(
    z.object({
      id: z.string().min(1).max(60),
      label: z.string().trim().min(1, 'Name the template').max(60),
      icon: z.string().max(40).optional(),
      fields: z.array(z.object({ label: z.string().max(100), type: z.string().max(20), value: z.string().max(500).default('') })).max(30),
    }),
    req.body
  );
  const settings = await VaultSettings.findOneAndUpdate(
    { user: req.user._id, 'customTemplates.49': { $exists: false } },
    { $push: { customTemplates: template } },
    { returnDocument: 'after' }
  );
  if (!settings) throw new HttpError(400, 'The template could not be saved.');
  res.json({ customTemplates: settings.customTemplates });
}

// --- AI access ---

const accessView = (entry) => (entry ? { active: true, expiresAt: entry.expiresAt, permissions: entry.permissions } : { active: false });

export async function aiStatus(req, res) {
  res.json(accessView(getOpenVault(req.user._id)));
}

export async function aiKey(req, res) {
  res.json(offerKey(req.user._id));
}

export async function aiOpen(req, res) {
  const { minutes, permissions, ...sealed } = parse(
    z.object({
      id: z.uuid(),
      cipherText: z.string().max(2000),
      iv: z.string().max(24),
      wrapped: z.string().max(100),
      minutes: z.number().int().min(5).max(120),
      permissions: z.object({ read: z.boolean(), write: z.boolean(), delete: z.boolean() }),
    }),
    req.body
  );
  keyFailures.check(req.user._id);
  const key = receiveKey(req.user._id, sealed);
  if (!(await isVaultKey(req.user._id, key))) {
    keyFailures.hit(req.user._id);
    throw new HttpError(400, 'That does not match your vault.');
  }
  const entry = openVault(req.user._id, key, minutes, permissions);
  const allowed = ['titles', ...Object.keys(permissions).filter((name) => permissions[name])].join(', ');
  await audit('AI_VAULT_OPENED', { req, user: req.user, level: 'WARN', message: `${minutes} minutes: ${allowed}` });
  res.json(accessView(entry));
}

export async function aiClose(req, res) {
  closeVault(req.user._id);
  await audit('AI_VAULT_CLOSED', { req, user: req.user });
  res.json({ active: false });
}

// --- One-time links (public: the link plus an emailed code is the credential) ---

const linkToken = z.string().min(20).max(100);

export async function getLink(req, res) {
  res.json(await describeLink(parse(linkToken, req.params.token)));
}

export async function sendLink(req, res) {
  await sendLinkCode(parse(linkToken, req.params.token));
  res.json({ ok: true });
}

export async function verifyLink(req, res) {
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }), req.body);
  const { user, item } = await openLink(parse(linkToken, req.params.token), code);
  await audit('VAULT_LINK_OPENED', { req, user: { _id: user }, message: item.title });
  res.json({ item });
}
