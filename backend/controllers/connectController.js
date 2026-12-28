import { z } from 'zod';
import AuditLog from '../models/AuditLog.js';
import McpGrant from '../models/McpGrant.js';
import { HttpError, objectId, parse } from '../lib/http.js';
import { OAuthError, SCOPES, approve, checkAuthorization, deny } from '../mcp/oauth.js';
import { audit, auditMessage } from '../services/audit.js';
import { revokeGrants } from '../services/sessions.js';

const params = z.record(z.string(), z.string().max(2000));

const translate = async (work) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof OAuthError) throw new HttpError(error.status, error.message);
    throw error;
  }
};

export async function describe(req, res) {
  const { client, params: request, scopes } = await translate(() => checkAuthorization(req, parse(params, req.query)));
  const target = new URL(request.redirect_uri);
  res.json({
    name: client.clientName,
    returnsTo: target.host || target.protocol.replace(':', ''),
    scopes: scopes.map((id) => ({ id, label: SCOPES[id] })),
  });
}

export async function decide(req, res) {
  const body = parse(z.object({ request: params, scopes: z.array(z.enum(Object.keys(SCOPES))) }), req.body);
  const redirect = await translate(() => (body.scopes.length ? approve(req, body.request, body.scopes) : deny(req, body.request)));
  res.json({ redirect });
}

/** Everything the AI apps page shows, except vault access, which lives with the vault. */
export async function apps(req, res) {
  const user = req.user._id;
  const [grants, activity] = await Promise.all([
    McpGrant.find({ user, revokedAt: null, activatedAt: { $ne: null } }).sort({ lastUsed: -1 }).lean(),
    AuditLog.find({ userId: user, $or: [{ app: { $ne: null } }, { event: /^(APP_|AI_VAULT_)/ }] }).sort({ timestamp: -1 }).limit(15).lean(),
  ]);
  res.json({
    permissions: Object.entries(SCOPES).map(([id, label]) => ({ id, label })),
    apps: grants.map((grant) => ({ id: grant._id, name: grant.clientName, scopes: grant.scopes, createdAt: grant.createdAt, lastUsed: grant.lastUsed })),
    activity: activity.map((entry) => ({ id: entry._id, event: entry.event, app: entry.app, message: auditMessage(entry), level: entry.level, timestamp: entry.timestamp })),
  });
}

/** Tools are looked up on every call, so a change applies to the app's very next request. */
export async function changeScopes(req, res) {
  const { scopes } = parse(z.object({ scopes: z.array(z.enum(Object.keys(SCOPES))).min(1, 'Leave at least one on, or disconnect the app') }), req.body);
  const grant = await McpGrant.findOneAndUpdate(
    { _id: parse(objectId, req.params.id), user: req.user._id, revokedAt: null },
    { scopes: [...new Set(scopes)] },
    { returnDocument: 'after' }
  );
  if (!grant) throw new HttpError(404, 'App not found.');
  await audit('APP_CHANGED', { req, user: req.user, app: grant.clientName });
  res.json({ scopes: grant.scopes });
}

export async function disconnect(req, res) {
  const grant = await McpGrant.findOne({ _id: parse(objectId, req.params.id), user: req.user._id, revokedAt: null });
  if (!grant) throw new HttpError(404, 'App not found.');
  await revokeGrants({ _id: grant._id });
  await audit('APP_DISCONNECTED', { req, user: req.user, app: grant.clientName });
  res.json({ ok: true });
}
