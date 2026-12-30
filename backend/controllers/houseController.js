import { z } from 'zod';
import DriveFile from '../models/DriveFile.js';
import DriveFolder from '../models/DriveFolder.js';
import HouseState from '../models/HouseState.js';
import { objectId, parse } from '../lib/http.js';

const ROOMS = 2000;
const room = z.union([objectId, z.enum(['hall', 'drive', 'vault'])]);
const metres = z.number().min(-1000).max(1000);
const cell = z.number().int().min(-20_000).max(20_000);
const change = z.strictObject({
  locked: z.boolean(),
  drawn: z.boolean(),
  open: z.array(room).max(60),
  dark: z.array(room).max(ROOMS),
  seen: z.array(room).max(ROOMS),
  spot: z.strictObject({ room, x: metres, z: metres, yaw: z.number().min(-10).max(10) }),
  plots: z.array(z.strictObject({
    id: room, parent: room, x: cell, y: cell, way: z.number().int().min(0).max(3), long: z.number().int().min(6).max(1000),
    path: z.array(z.tuple([cell, cell])).min(2).max(200).optional(), under: z.boolean().optional(),
  })).max(ROOMS),
}).partial();

/** The house as it was left, and the rooms it has now. Nothing about the vault is in here. */
export async function look(req, res) {
  const user = req.user._id;
  const [state, folders, files] = await Promise.all([
    HouseState.findOne({ user }).select('-_id locked drawn open dark seen spot plots').lean(),
    DriveFolder.find({ user, isTrash: false }).select('name parent').sort({ _id: 1 }).limit(ROOMS).lean(),
    DriveFile.aggregate([{ $match: { user, isTrash: false } }, { $group: { _id: '$folder', count: { $sum: 1 } } }]),
  ]);
  const count = new Map(files.map((entry) => [String(entry._id), entry.count]));
  res.json({
    state: state || {},
    rooms: [
      { id: 'drive', name: 'Drive', parent: 'hall', files: count.get('null') || 0 },
      ...folders.map((folder) => ({ id: folder._id, name: folder.name, parent: folder.parent || 'drive', files: count.get(String(folder._id)) || 0 })),
    ],
  });
}

/** Remember what changed. Everything else stays as it was. */
export async function remember(req, res) {
  await HouseState.updateOne({ user: req.user._id }, { $set: parse(change, req.body) }, { upsert: true });
  res.json({ ok: true });
}
