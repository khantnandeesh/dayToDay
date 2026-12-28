import express from 'express';
import rateLimit from 'express-rate-limit';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { env } from '../config/env.js';
import { ipLimit } from '../lib/limiter.js';
import { OAuthError, authenticate, baseUrl, checkAuthorization, exchangeToken, registerClient, resourceMetadata, revokeToken, serverMetadata } from './oauth.js';
import { createServer } from './tools.js';

export const mcpRouter = express.Router();

const paths = ['/mcp', '/mcp/*', '/oauth/*', '/.well-known/*'];

// Bearer tokens only and no cookies, so any origin may call these.
mcpRouter.use(paths, (req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
    'Access-Control-Max-Age': '86400',
  });
  return req.method === 'OPTIONS' ? res.sendStatus(204) : next();
});
mcpRouter.use(paths, ipLimit(600));

// --- Discovery and OAuth ---

mcpRouter.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/*'], (req, res) => res.json(resourceMetadata(req)));
mcpRouter.get(
  ['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/*', '/.well-known/openid-configuration'],
  (req, res) => res.json(serverMetadata(req))
);

const body = [express.urlencoded({ extended: false, limit: '20kb' }), express.json({ limit: '20kb' })];
const oauth = (work) => async (req, res, next) => {
  try {
    req.body ||= {};
    await work(req, res);
  } catch (error) {
    if (!(error instanceof OAuthError)) return next(error);
    return res.status(error.status).json({ error: error.code, error_description: error.message });
  }
  return undefined;
};

// Sign-in and approval happen on the website, with the same login and second step as everywhere else.
mcpRouter.get('/oauth/authorize', async (req, res, next) => {
  const page = new URL('/connect', env.frontendUrl);
  try {
    const { params } = await checkAuthorization(req, req.query);
    for (const [key, value] of Object.entries(params)) if (value !== undefined) page.searchParams.set(key, value);
    return res.redirect(page.href);
  } catch (error) {
    if (!(error instanceof OAuthError)) return next(error);
    if (error.redirect) return res.redirect(error.redirect);
    page.searchParams.set('error', error.code);
    return res.redirect(page.href);
  }
});
mcpRouter.post('/oauth/register', ipLimit(30, 60), body, oauth(async (req, res) => res.status(201).json(await registerClient(req.body))));
mcpRouter.post('/oauth/token', ipLimit(120), body, oauth(async (req, res) => res.json(await exchangeToken(req))));
mcpRouter.post('/oauth/revoke', ipLimit(60), body, oauth(async (req, res) => {
  await revokeToken(req);
  res.json({});
}));

// --- MCP ---

const perApp = rateLimit({
  windowMs: 60_000,
  limit: 240,
  keyGenerator: (req) => String(req.mcp.grant._id),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests' } },
});

async function requireToken(req, res, next) {
  try {
    req.mcp = await authenticate(req);
  } catch (error) {
    return next(error);
  }
  if (req.mcp) return next();
  const reason = req.get('authorization') ? ', error="invalid_token"' : '';
  res.set('WWW-Authenticate', `Bearer resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource/mcp"${reason}`);
  return res.status(401).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sign in to DayToDay to use this server' } });
}

// Streamable HTTP without sessions: every request stands alone, so restarts and deploys never break a client.
// The /mcp/sse address from older setups answers the same way.
const endpoints = ['/mcp', '/mcp/sse'];
mcpRouter.post(endpoints, requireToken, perApp, express.json({ limit: '15mb' }), async (req, res, next) => {
  const server = createServer({ ...req.mcp, req });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => server.close().catch(() => {}));
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    next(error);
  }
});
mcpRouter.all(endpoints, requireToken, (req, res) =>
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Use POST' } })
);
