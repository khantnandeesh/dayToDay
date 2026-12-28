import { z } from 'zod';
import McpGrant from '../models/McpGrant.js';
import { env } from '../config/env.js';
import { HttpError, objectId, parse } from '../lib/http.js';
import { OAuthError, SCOPES, approve, checkAuthorization, deny } from '../mcp/oauth.js';
import { audit } from '../services/audit.js';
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

export async function apps(req, res) {
  const grants = await McpGrant.find({ user: req.user._id, revokedAt: null, activatedAt: { $ne: null } }).sort({ lastUsed: -1 }).lean();
  res.json({
    url: `${env.frontendUrl}/mcp`,
    apps: grants.map((grant) => ({
      id: grant._id,
      name: grant.clientName,
      scopes: grant.scopes.map((id) => SCOPES[id] || id),
      createdAt: grant.createdAt,
      lastUsed: grant.lastUsed,
    })),
  });
}

export async function disconnect(req, res) {
  const count = await revokeGrants({ _id: parse(objectId, req.params.id), user: req.user._id });
  if (!count) throw new HttpError(404, 'App not found.');
  await audit('APP_DISCONNECTED', { req, user: req.user });
  res.json({ ok: true });
}
