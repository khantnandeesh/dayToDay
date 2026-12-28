import DriveFile from '../models/DriveFile.js';
import DriveFolder from '../models/DriveFolder.js';
import { env } from '../config/env.js';
import { randomToken } from '../lib/crypto.js';
import { HttpError, escapeRegExp } from '../lib/http.js';
import * as storage from './storage.js';

/** All Drive rules live here, so the website and the MCP server cannot drift apart. */
export const QUOTA = 5 * 1024 ** 3;

const modelFor = (type) => (type === 'folder' ? DriveFolder : DriveFile);
const keyPrefix = (userId) => `users/${userId}/`;

export function cleanName(name) {
  // eslint-disable-next-line no-control-regex
  const clean = String(name).replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(0, 200);
  if (!clean || clean === '.' || clean === '..') throw new HttpError(400, 'Enter a valid name.');
  return clean;
}

const newKey = (userId, name) => `${keyPrefix(userId)}${randomToken(12)}-${name.replace(/[^\w.-]+/g, '_').slice(-80)}`;

export async function usage(userId) {
  const [total] = await DriveFile.aggregate([{ $match: { user: userId } }, { $group: { _id: null, bytes: { $sum: '$size' } } }]);
  return total?.bytes || 0;
}

export async function checkQuota(userId, size) {
  if ((await usage(userId)) + size > QUOTA) throw new HttpError(403, 'Your 5 GB of storage is full.');
}

export async function getFolder(userId, id) {
  if (!id) return null;
  const folder = await DriveFolder.findOne({ _id: id, user: userId, isTrash: false });
  if (!folder) throw new HttpError(404, 'Folder not found.');
  return folder;
}

export async function getFile(userId, id) {
  const file = await DriveFile.findOne({ _id: id, user: userId });
  if (!file) throw new HttpError(404, 'File not found.');
  return file;
}

/** Path from the root down to this folder, for breadcrumbs. */
export async function folderPath(userId, folder) {
  const path = [];
  for (let current = folder; current && path.length < 50; ) {
    path.unshift({ id: String(current._id), name: current.name });
    current = current.parent ? await DriveFolder.findOne({ _id: current.parent, user: userId }) : null;
  }
  return path;
}

export async function list(userId, { folderId = null, trash = false } = {}) {
  const folder = trash ? null : await getFolder(userId, folderId);
  const [files, folders] = await Promise.all([
    DriveFile.find({ user: userId, isTrash: trash, ...(!trash && { folder: folder?._id ?? null }) }).sort({ createdAt: -1 }).lean(),
    DriveFolder.find({ user: userId, isTrash: trash, ...(!trash && { parent: folder?._id ?? null }) }).sort({ name: 1 }).lean(),
  ]);
  return { files, folders, path: await folderPath(userId, folder) };
}

export async function search(userId, query, limit = 50) {
  const name = new RegExp(escapeRegExp(query), 'i');
  const [files, folders] = await Promise.all([
    DriveFile.find({ user: userId, isTrash: false, name }).sort({ updatedAt: -1 }).limit(limit).lean(),
    DriveFolder.find({ user: userId, isTrash: false, name }).limit(limit).lean(),
  ]);
  return { files, folders };
}

export async function createFolder(userId, name, parentId = null) {
  const parent = await getFolder(userId, parentId);
  try {
    return await DriveFolder.create({ user: userId, name: cleanName(name), parent: parent?._id ?? null });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'A folder with that name already exists here.');
    throw error;
  }
}

// --- Uploads ---

export async function startUpload(userId, { name, size, mimeType, folderId = null }) {
  const clean = cleanName(name);
  await getFolder(userId, folderId);
  await checkQuota(userId, size);
  const key = newKey(userId, clean);
  return { key, url: await storage.uploadUrl(key, mimeType) };
}

/** The key must belong to this user, and size and type come from storage rather than from the caller. */
export async function finishUpload(userId, { key, name, folderId = null }) {
  if (!key.startsWith(keyPrefix(userId)) || key.includes('..')) throw new HttpError(403, 'That upload is not yours.');
  const clean = cleanName(name);
  const folder = await getFolder(userId, folderId);
  if (await DriveFile.exists({ r2Key: key })) throw new HttpError(409, 'That upload was already saved.');
  const object = await storage.headObject(key);
  if (!object) throw new HttpError(400, 'The file has not finished uploading.');
  try {
    await checkQuota(userId, object.ContentLength);
  } catch (error) {
    await storage.removeObject(key).catch(() => {});
    throw error;
  }
  return DriveFile.create({
    user: userId,
    folder: folder?._id ?? null,
    name: clean,
    size: object.ContentLength,
    mimeType: object.ContentType || 'application/octet-stream',
    r2Key: key,
  });
}

export async function saveBuffer(userId, { name, buffer, mimeType, folderId = null }) {
  const clean = cleanName(name);
  const folder = await getFolder(userId, folderId);
  await checkQuota(userId, buffer.length);
  const key = newKey(userId, clean);
  await storage.putObject(key, buffer, mimeType);
  return DriveFile.create({ user: userId, folder: folder?._id ?? null, name: clean, size: buffer.length, mimeType, r2Key: key });
}

// --- Changes ---

async function update(userId, type, id, change) {
  try {
    const item = await modelFor(type).findOneAndUpdate({ _id: id, user: userId }, change, { returnDocument: 'after' });
    if (!item) throw new HttpError(404, `${type === 'folder' ? 'Folder' : 'File'} not found.`);
    return item;
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'A folder with that name already exists here.');
    throw error;
  }
}

export const rename = (userId, type, id, name) => update(userId, type, id, { name: cleanName(name) });
export const trash = (userId, type, id) =>
  update(userId, type, id, {
    isTrash: true,
    trashDate: new Date(),
    ...(type === 'file' && { isPublic: false, shareToken: null, shareExpires: null }),
  });

export async function restore(userId, type, id) {
  const field = type === 'folder' ? 'parent' : 'folder';
  const item = await modelFor(type).findOne({ _id: id, user: userId });
  // If the folder it lived in is gone or also in the trash, put it back at the top level.
  const home = item?.[field] && (await DriveFolder.exists({ _id: item[field], user: userId, isTrash: false }));
  return update(userId, type, id, { isTrash: false, trashDate: null, ...(!home && { [field]: null }) });
}

export async function move(userId, type, id, folderId = null) {
  const target = await getFolder(userId, folderId);
  if (type === 'folder' && target) {
    const path = await folderPath(userId, target);
    if (path.some((step) => step.id === String(id))) throw new HttpError(400, 'A folder cannot be moved into itself.');
  }
  return update(userId, type, id, { [type === 'folder' ? 'parent' : 'folder']: target?._id ?? null });
}

async function destroyFile(file) {
  // Storage first: if that fails the record stays, so nothing is orphaned or silently kept.
  await storage.removeObject(file.r2Key);
  await file.deleteOne();
}

export async function destroy(userId, type, id) {
  if (type === 'file') return destroyFile(await getFile(userId, id));
  const folder = await DriveFolder.findOne({ _id: id, user: userId });
  if (!folder) throw new HttpError(404, 'Folder not found.');
  for (const child of await DriveFolder.find({ parent: folder._id, user: userId })) await destroy(userId, 'folder', child._id);
  for (const file of await DriveFile.find({ folder: folder._id, user: userId })) await destroyFile(file);
  return folder.deleteOne();
}

export async function destroyAll(userId) {
  for (const file of await DriveFile.find({ user: userId })) await destroyFile(file);
  await DriveFolder.deleteMany({ user: userId });
}

// --- Sharing ---

export async function share(userId, id, days = null) {
  const file = await getFile(userId, id);
  if (file.isTrash) throw new HttpError(400, 'Restore the file before sharing it.');
  file.isPublic = true;
  file.shareToken ||= randomToken();
  file.shareExpires = days ? new Date(Date.now() + days * 86_400_000) : null;
  await file.save();
  return { url: shareUrl(file), expiresAt: file.shareExpires };
}

export const shareUrl = (file) => (file.shareToken ? `${env.frontendUrl}/share/${file.shareToken}` : null);

export const unshare = (userId, id) => update(userId, 'file', id, { isPublic: false, shareToken: null, shareExpires: null });

export async function openShare(token) {
  const file = await DriveFile.findOne({ shareToken: token, isPublic: true, isTrash: false });
  if (!file || (file.shareExpires && file.shareExpires < new Date())) throw new HttpError(404, 'This link no longer works.');
  // Trashing a folder also closes links to what is inside it.
  for (let id = file.folder, depth = 0; id && depth < 50; depth += 1) {
    const folder = await DriveFolder.findById(id);
    if (!folder || folder.isTrash) throw new HttpError(404, 'This link no longer works.');
    id = folder.parent;
  }
  return file;
}
