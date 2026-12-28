import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import McpGrant from '../models/McpGrant.js';
import McpOAuthClient from '../models/McpOAuthClient.js';
import McpToken from '../models/McpToken.js';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { randomToken, safeEqual, sha256 } from '../lib/crypto.js';
import { audit } from '../services/audit.js';
import { revokeGrants } from '../services/sessions.js';

export const SCOPES = {
  'drive.read': 'See and read files in Drive',
  'drive.write': 'Upload, change, share and delete files in Drive',
  vault: 'Use the password vault, after you unlock it each time',
  account: 'See your profile, devices and security activity, and sign devices out',
};
const ALL_SCOPES = Object.keys(SCOPES);

const MINUTE = 60_000;
const CODE_MS = 5 * MINUTE;
const ACCESS_MS = 60 * MINUTE;
const REFRESH_MS = 60 * 24 * 60 * MINUTE;
// A retry after a dropped connection may repeat a refresh. Later reuse means the token was stolen.
const REFRESH_GRACE_MS = MINUTE;

export class OAuthError extends Error {
  constructor(code, description, status = 400) {
    super(description);
    this.code = code;
    this.status = status;
  }
}

/** The API's own address. Sign-in always runs here, so an app sees one issuer however it connected. */
const authUrl = (req) => env.publicUrl || `${req.protocol}://${req.get('host')}`;

/** The address the app itself used, limited to ones we know. Apps check that it matches what they were given. */
export const baseUrl = (req) => env.sites.find((site) => new URL(site).host === req.get('x-forwarded-host')) || authUrl(req);

export const resourceMetadata = (req) => ({
  resource: `${baseUrl(req)}/mcp`,
  authorization_servers: [authUrl(req)],
  scopes_supported: ALL_SCOPES,
  bearer_methods_supported: ['header'],
  resource_name: 'DayToDay',
});

export const serverMetadata = (req) => {
  const base = authUrl(req);
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    scopes_supported: ALL_SCOPES,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token', 'client_credentials'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
};

// --- Clients ---

const isLoopback = (url) => url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

function parseRedirect(uri) {
  try {
    const url = new URL(uri);
    if (url.hash || url.username || url.password) return null;
    if (url.protocol === 'https:' || isLoopback(url)) return url;
    // Desktop apps such as cursor:// and vscode://. Never anything a browser would run or open locally.
    const unsafe = ['http:', 'javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'about:', 'ws:', 'wss:', 'ftp:', 'intent:', 'view-source:'];
    return unsafe.includes(url.protocol) ? null : url;
  } catch {
    return null;
  }
}

function redirectAllowed(registered, uri) {
  if (registered.includes(uri)) return Boolean(parseRedirect(uri));
  const url = parseRedirect(uri);
  if (!url || !isLoopback(url)) return false;
  // Native apps pick a free port each time (RFC 8252), so the port is ignored for loopback addresses.
  return registered.some((entry) => {
    const known = parseRedirect(entry);
    return known && isLoopback(known) && known.hostname === url.hostname && known.pathname === url.pathname && known.search === url.search;
  });
}

async function findClient(clientId) {
  if (typeof clientId !== 'string' || !clientId) return null;
  if (env.mcp.clientId && clientId === env.mcp.clientId) {
    return { clientId, clientName: 'Private client', redirectUris: env.mcp.redirectUris, isStatic: true, confidential: true };
  }
  const client = await McpOAuthClient.findOne({ clientId, status: 'active' }).select('+clientSecretHash');
  if (!client) return null;
  return {
    clientId,
    clientName: client.clientName,
    redirectUris: client.redirectUris,
    confidential: client.tokenEndpointAuthMethod !== 'none',
    secretHash: client.clientSecretHash,
  };
}

const registration = z.object({
  client_name: z.string().trim().max(100).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_basic', 'client_secret_post']).default('client_secret_basic'),
});

export async function registerClient(input) {
  const result = registration.safeParse(input ?? {});
  if (!result.success) throw new OAuthError('invalid_client_metadata', 'Provide redirect_uris and a supported auth method.');
  const { client_name: name, redirect_uris: redirectUris, token_endpoint_auth_method: method } = result.data;
  if (!redirectUris.every(parseRedirect)) throw new OAuthError('invalid_redirect_uri', 'Redirect URIs must use https, loopback or an app scheme.');

  const clientId = `mcp_${randomToken(16)}`;
  const secret = method === 'none' ? null : randomToken();
  await McpOAuthClient.create({
    clientId,
    clientName: name || 'MCP client',
    redirectUris,
    tokenEndpointAuthMethod: method,
    clientSecretHash: secret ? await bcrypt.hash(secret, 10) : undefined,
  });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(secret && { client_secret: secret, client_secret_expires_at: 0 }),
    client_name: name || 'MCP client',
    redirect_uris: redirectUris,
    token_endpoint_auth_method: method,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  };
}

async function authenticateClient(req) {
  let { client_id: clientId, client_secret: secret } = req.body;
  const basic = /^Basic (.+)$/i.exec(req.get('authorization') || '');
  if (basic) {
    const [id, ...rest] = Buffer.from(basic[1], 'base64').toString('utf8').split(':');
    const decode = (text) => {
      try {
        return decodeURIComponent(text.replace(/\+/g, ' '));
      } catch {
        return text;
      }
    };
    clientId = decode(id);
    secret = decode(rest.join(':'));
  }
  const denied = new OAuthError('invalid_client', 'Unknown client or wrong secret.', 401);
  const client = await findClient(clientId);
  if (!client) throw denied;
  if (client.confidential) {
    if (typeof secret !== 'string' || !secret) throw denied;
    const valid = client.isStatic
      ? Boolean(env.mcp.clientSecret) && safeEqual(secret, env.mcp.clientSecret)
      : Boolean(client.secretHash) && (await bcrypt.compare(secret, client.secretHash));
    if (!valid) throw denied;
  }
  McpOAuthClient.updateOne({ clientId }, { lastUsed: new Date() }).catch(() => {});
  return client;
}

// --- Authorization ---

const text = (max = 500) => z.string().max(max);
const authorization = z.object({
  client_id: text(),
  redirect_uri: text(),
  response_type: text().optional(),
  scope: text().optional(),
  state: text(2000).optional(),
  code_challenge: text().optional(),
  code_challenge_method: text().optional(),
  resource: text().optional(),
});

function redirectWith(req, uri, params) {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value);
  url.searchParams.set('iss', authUrl(req));
  return url.href;
}

/** Checked twice: when the client opens the page, and again when the user approves. */
export async function checkAuthorization(req, input) {
  const result = authorization.safeParse(input);
  if (!result.success) throw new OAuthError('invalid_request', 'The app sent an incomplete request.');
  const params = result.data;

  // Until the redirect address is proven to belong to the client, errors must stay on our side.
  const client = await findClient(params.client_id);
  if (!client) throw new OAuthError('invalid_client', 'This app is not registered or was blocked. Remove it in the app and connect again.');
  if (!redirectAllowed(client.redirectUris, params.redirect_uri)) {
    throw new OAuthError('invalid_request', 'The app asked to return to an address it did not register.');
  }

  const fail = (code, description) => {
    const error = new OAuthError(code, description);
    error.redirect = redirectWith(req, params.redirect_uri, { error: code, error_description: description, state: params.state });
    return error;
  };
  if (params.response_type !== 'code') throw fail('unsupported_response_type', 'Only the code response type is supported.');
  if (params.code_challenge ? params.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(params.code_challenge) : !client.isStatic) {
    throw fail('invalid_request', 'PKCE with S256 is required.');
  }
  if (params.resource) {
    let origin;
    try {
      ({ origin } = new URL(params.resource));
    } catch {
      /* handled below */
    }
    if (![...env.sites, env.publicUrl, `${req.protocol}://${req.get('host')}`].includes(origin)) throw fail('invalid_target', 'Unknown resource.');
  }

  const requested = (params.scope || '').split(/\s+/).filter((scope) => scope in SCOPES);
  return { client, params, scopes: requested.length ? [...new Set(requested)] : ALL_SCOPES };
}

export async function approve(req, input, scopes) {
  const { client, params, scopes: offered } = await checkAuthorization(req, input);
  const granted = offered.filter((scope) => scopes.includes(scope));
  if (!granted.length) return deny(req, input);

  const grant = await McpGrant.create({ user: req.user._id, clientId: client.clientId, clientName: client.clientName, scopes: granted });
  const code = randomToken();
  await McpToken.create({
    tokenHash: sha256(code),
    kind: 'code',
    grant: grant._id,
    redirectUri: params.redirect_uri,
    codeChallenge: params.code_challenge,
    expiresAt: new Date(Date.now() + CODE_MS),
  });
  await audit('APP_CONNECTED', { req, user: req.user, app: client.clientName });
  return redirectWith(req, params.redirect_uri, { code, state: params.state });
}

export async function deny(req, input) {
  const { params } = await checkAuthorization(req, input);
  return redirectWith(req, params.redirect_uri, { error: 'access_denied', state: params.state });
}

// --- Tokens ---

async function issueTokens(grant, withRefresh = true) {
  const access = randomToken();
  const refresh = randomToken();
  const now = Date.now();
  await McpToken.create([
    { tokenHash: sha256(access), kind: 'access', grant: grant._id, expiresAt: new Date(now + ACCESS_MS) },
    ...(withRefresh ? [{ tokenHash: sha256(refresh), kind: 'refresh', grant: grant._id, expiresAt: new Date(now + REFRESH_MS) }] : []),
  ]);
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_MS / 1000,
    ...(withRefresh && { refresh_token: refresh }),
    scope: grant.scopes.join(' '),
  };
}

const invalidGrant = () => new OAuthError('invalid_grant', 'The code or token is invalid, expired or already used.');

async function useToken(kind, value, client) {
  if (typeof value !== 'string' || !value) throw invalidGrant();
  const filter = { tokenHash: sha256(value), kind, expiresAt: { $gt: new Date() } };
  const token = await McpToken.findOneAndUpdate({ ...filter, usedAt: null }, { usedAt: new Date() }).populate('grant');
  if (token) {
    if (!token.grant || token.grant.revokedAt || token.grant.clientId !== client.clientId) throw invalidGrant();
    return token;
  }
  const reused = await McpToken.findOne(filter).populate('grant');
  if (!reused?.grant || reused.grant.clientId !== client.clientId) throw invalidGrant();
  if (kind === 'refresh' && !reused.grant.revokedAt && Date.now() - reused.usedAt < REFRESH_GRACE_MS) return reused;
  if (kind === 'refresh' && (await neverArrived(reused))) return reused;
  await revokeGrants({ _id: reused.grant._id });
  await audit('APP_TOKEN_REUSED', { user: { _id: reused.grant.user }, level: 'ERROR', app: client.clientName, message: 'An old key was used again. Connect the app again.' });
  throw invalidGrant();
}

/**
 * A laptop that sleeps mid-refresh never receives its new tokens and later retries with the old one. That is
 * safe to accept while nothing issued since has been used. The unclaimed tokens are retired, so if they do
 * show up later it counts as theft and disconnects the app.
 */
async function neverArrived(token) {
  const { grant } = token;
  if (grant.revokedAt || grant.lastUsed > new Date(token.usedAt.getTime() + REFRESH_GRACE_MS)) return false;
  const later = { grant: grant._id, kind: 'refresh', expiresAt: { $gt: token.expiresAt } };
  if (await McpToken.exists({ ...later, usedAt: { $ne: null } })) return false;
  await McpToken.updateMany(later, { usedAt: new Date(0) });
  await McpToken.updateOne({ _id: token._id }, { usedAt: new Date() });
  return true;
}

async function requireActiveUser(grant) {
  if (!(await User.exists({ _id: grant.user, isActive: true }))) throw invalidGrant();
}

export async function exchangeToken(req) {
  const client = await authenticateClient(req);
  const { grant_type: type } = req.body;

  if (type === 'authorization_code') {
    const code = await useToken('code', req.body.code, client);
    if (code.redirectUri !== req.body.redirect_uri) throw invalidGrant();
    if (code.codeChallenge) {
      const challenge = crypto.createHash('sha256').update(String(req.body.code_verifier || '')).digest('base64url');
      if (!safeEqual(challenge, code.codeChallenge)) throw invalidGrant();
    }
    await requireActiveUser(code.grant);
    await McpGrant.updateOne({ _id: code.grant._id }, { activatedAt: new Date(), lastUsed: new Date() });
    return issueTokens(code.grant);
  }

  if (type === 'refresh_token') {
    const refresh = await useToken('refresh', req.body.refresh_token, client);
    await requireActiveUser(refresh.grant);
    return issueTokens(refresh.grant);
  }

  if (type === 'client_credentials' && client.isStatic && env.mcp.userId) {
    const user = /^[a-f\d]{24}$/i.test(env.mcp.userId) && (await User.findOne({ _id: env.mcp.userId, isActive: true }));
    if (!user) throw new OAuthError('invalid_grant', 'MCP_OAUTH_USER_ID does not match an active account.');
    const grant = await McpGrant.findOneAndUpdate(
      { user: user._id, clientId: client.clientId, clientName: 'Private client (automatic)', revokedAt: null },
      { scopes: ALL_SCOPES, activatedAt: new Date() },
      { upsert: true, returnDocument: 'after' }
    );
    return issueTokens(grant, false);
  }
  throw new OAuthError('unsupported_grant_type', 'That grant type is not supported.');
}

export async function revokeToken(req) {
  const client = await authenticateClient(req);
  const token = await McpToken.findOne({ tokenHash: sha256(req.body.token || '') }).populate('grant');
  if (token?.grant?.clientId === client.clientId) await revokeGrants({ _id: token.grant._id });
}

/** Resolve a bearer token to a live grant and user, or null. */
export async function authenticate(req) {
  const [, value] = /^Bearer ([\w-]{20,200})$/i.exec(req.get('authorization') || '') || [];
  if (!value) return null;
  const token = await McpToken.findOne({ tokenHash: sha256(value), kind: 'access', expiresAt: { $gt: new Date() } }).populate({
    path: 'grant',
    populate: { path: 'user' },
  });
  const grant = token?.grant;
  if (!grant || grant.revokedAt || !grant.user?.isActive) return null;
  if (Date.now() - (grant.lastUsed || 0) > MINUTE) McpGrant.updateOne({ _id: grant._id }, { lastUsed: new Date() }).catch(() => {});
  return { grant, user: grant.user };
}
