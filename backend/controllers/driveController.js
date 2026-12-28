import { z } from 'zod';
import { objectId, parse } from '../lib/http.js';
import { downloadUrl } from '../services/storage.js';
import * as drive from '../services/drive.js';

const folderId = objectId.nullish().transform((id) => id ?? null);
const target = z.object({ id: objectId, type: z.enum(['file', 'folder']) });
const mimeType = z.string().max(150).regex(/^[\w.+-]+\/[\w.+-]+(;.*)?$/).catch('application/octet-stream');

export const fileView = (file) => ({
  id: file._id,
  name: file.name,
  size: file.size,
  mimeType: file.mimeType,
  folderId: file.folder,
  createdAt: file.createdAt,
  updatedAt: file.updatedAt,
  shareUrl: file.isPublic ? drive.shareUrl(file) : null,
  shareExpires: file.shareExpires,
});
export const folderView = (folder) => ({ id: folder._id, name: folder.name, parentId: folder.parent, updatedAt: folder.updatedAt });

export async function content(req, res) {
  const query = parse(
    z.object({ folder: objectId.optional(), trash: z.enum(['true', 'false']).optional(), q: z.string().trim().max(200).optional() }),
    req.query
  );
  const result = query.q
    ? { ...(await drive.search(req.user._id, query.q)), path: [] }
    : await drive.list(req.user._id, { folderId: query.folder, trash: query.trash === 'true' });
  res.json({
    files: result.files.map(fileView),
    folders: result.folders.map(folderView),
    path: result.path,
    usage: await drive.usage(req.user._id),
    quota: drive.QUOTA,
  });
}

export async function createFolder(req, res) {
  const body = parse(z.object({ name: z.string().max(300), parentId: folderId }), req.body);
  res.status(201).json(folderView(await drive.createFolder(req.user._id, body.name, body.parentId)));
}

export async function startUpload(req, res) {
  const body = parse(
    z.object({ name: z.string().max(300), size: z.number().int().min(0).max(drive.QUOTA), mimeType, folderId }),
    req.body
  );
  res.json({ ...(await drive.startUpload(req.user._id, body)), mimeType: body.mimeType });
}

export async function finishUpload(req, res) {
  const body = parse(z.object({ key: z.string().max(500), name: z.string().max(300), folderId }), req.body);
  res.status(201).json(fileView(await drive.finishUpload(req.user._id, body)));
}

export async function fileUrl(req, res) {
  const file = await drive.getFile(req.user._id, parse(objectId, req.params.id));
  res.json({ url: await downloadUrl(file, { download: req.query.download === 'true' }) });
}

export async function rename(req, res) {
  const { id, type, name } = parse(target.extend({ name: z.string().max(300) }), req.body);
  await drive.rename(req.user._id, type, id, name);
  res.json({ ok: true });
}

export async function move(req, res) {
  const body = parse(target.extend({ folderId }), req.body);
  await drive.move(req.user._id, body.type, body.id, body.folderId);
  res.json({ ok: true });
}

const simple = (action) => async (req, res) => {
  const { id, type } = parse(target, req.body);
  await action(req.user._id, type, id);
  res.json({ ok: true });
};
export const trash = simple(drive.trash);
export const restore = simple(drive.restore);
export const destroy = simple(drive.destroy);

export async function share(req, res) {
  const { id, days } = parse(z.object({ id: objectId, days: z.number().int().min(1).max(365).nullish() }), req.body);
  res.json(await drive.share(req.user._id, id, days));
}

export async function unshare(req, res) {
  await drive.unshare(req.user._id, parse(z.object({ id: objectId }), req.body).id);
  res.json({ ok: true });
}

export async function publicFile(req, res) {
  const file = await drive.openShare(parse(z.string().min(20).max(100), req.params.token));
  const { name, size, mimeType: type } = file;
  const [url, download] = await Promise.all([downloadUrl(file), downloadUrl(file, { download: true })]);
  res.json({ name, size, mimeType: type, url, downloadUrl: download });
}
