// Starts the real server on a throwaway database and a stand-in for file storage, then connects the way an
// AI app does: discovery, registration, sign-in with an emailed code, consent, tokens and every tool.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5055;
const BASE = `http://127.0.0.1:${PORT}`;
const step = (name) => console.log(`ok  ${name}`);

// --- Stand-in for R2 ---
const objects = new Map();
const storage = http.createServer((req, res) => {
  const key = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk)).on('end', () => {
    const object = objects.get(key);
    if (req.method === 'PUT') {
      objects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type'] });
      return res.end();
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      return res.writeHead(204).end();
    }
    if (!object) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': object.type || 'application/octet-stream', 'Content-Length': object.body.length });
    return res.end(req.method === 'HEAD' ? undefined : object.body);
  });
});
await new Promise((resolve) => storage.listen(0, '127.0.0.1', resolve));

let output = '';
const server = spawn(process.execPath, ['index.js'], {
  cwd: root,
  env: {
    PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', PORT, JWT_SECRET: 'a-test-secret-that-is-long-enough',
    FRONTEND_URL: 'http://localhost:3000', HTTPS_PROXY: process.env.HTTPS_PROXY || '', NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS || '',
    R2_ENDPOINT: `http://127.0.0.1:${storage.address().port}`, R2_BUCKET: 'test', R2_ACCESS_KEY_ID: 'x', R2_SECRET_ACCESS_KEY: 'x',
  },
});
server.stdout.on('data', (chunk) => (output += chunk));
server.stderr.on('data', (chunk) => (output += chunk));

const until = async (check) => {
  for (let i = 0; i < 600; i += 1) {
    const value = await check();
    if (value) return value;
    if (server.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out');
};

let cookie = '';
async function api(method, url, body, { status = 200, headers = {} } = {}) {
  const response = await fetch(`${BASE}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'daytoday', 'X-Device-Id': 'test-device-1', Cookie: cookie, ...headers },
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, `${method} ${url}: ${JSON.stringify(data)}`);
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return data;
}
const lastCode = () => output.match(/\] (\d{6}) /g)?.at(-1).slice(2, 8);

const form = (url, body) => fetch(`${BASE}${url}`, { method: 'POST', body: new URLSearchParams(body) });

try {
  await until(() => output.includes('API listening'));

  // --- Sign-in ---
  const email = 'owner@example.com';
  const password = 'correct horse battery';
  await api('POST', '/auth/register', { name: 'Owner', email, password: 'short' }, { status: 400 });
  const { challenge } = await api('POST', '/auth/register', { name: 'Owner', email, password }, { status: 201 });
  await api('GET', '/auth/me', null, { status: 401 });
  const code = await until(lastCode);
  await api('POST', '/auth/verify', { challenge, code: code === '000000' ? '111111' : '000000' }, { status: 400 });
  await api('POST', '/auth/verify', { challenge, code });
  await api('POST', '/auth/verify', { challenge, code }, { status: 410 });
  assert.equal((await api('GET', '/auth/me')).user.email, email);
  await api('POST', '/auth/login', { email: { $ne: null }, password: 'x' }, { status: 400 });
  await api('PATCH', '/auth/me', { name: 'x' }, { status: 403, headers: { 'X-Requested-With': '' } });
  await api('GET', '/admin/overview', null, { status: 403 });
  step('sign-in needs the emailed code, codes work once, cross-site and admin requests are refused');

  // --- Discovery and registration ---
  const locked = await fetch(`${BASE}/mcp`, { method: 'POST', body: '{}' });
  assert.equal(locked.status, 401);
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(locked.headers.get('www-authenticate'))[1];
  const resource = await (await fetch(metadataUrl)).json();
  assert.equal(resource.resource, `${BASE}/mcp`);
  const metadata = await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();

  const register = (body) => fetch(metadata.registration_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await register({ redirect_uris: ['javascript:alert(1)'] })).status, 400);
  const client = await (await register({ client_name: 'Test app', redirect_uris: ['http://127.0.0.1/callback'], token_endpoint_auth_method: 'none' })).json();

  const verifier = crypto.randomBytes(32).toString('base64url');
  const request = {
    client_id: client.client_id, redirect_uri: 'http://127.0.0.1:43210/callback', response_type: 'code', state: 'abc', resource: resource.resource,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  };
  const authorize = async (params) => (await fetch(`${metadata.authorization_endpoint}?${new URLSearchParams(params)}`, { redirect: 'manual' })).headers.get('location');
  assert.match(await authorize(request), /^http:\/\/localhost:3000\/connect\?client_id=/);
  assert.match(await authorize({ ...request, redirect_uri: 'https://evil.example/' }), /^http:\/\/localhost:3000\/connect\?error=invalid_request/);
  const { code_challenge: _challenge, ...withoutPkce } = request;
  assert.match(await authorize(withoutPkce), /^http:\/\/127\.0\.0\.1:43210\/callback\?error=invalid_request/);
  step('discovery, registration, redirect and PKCE checks');

  // --- Consent and tokens ---
  const details = await api('GET', `/connect/request?${new URLSearchParams(request)}`);
  assert.equal(details.name, 'Test app');
  const connect = async (scopes) => {
    const { redirect } = await api('POST', '/connect/decide', { request, scopes });
    const url = new URL(redirect);
    assert.equal(url.searchParams.get('state'), 'abc');
    return url.searchParams.get('code');
  };
  const exchange = (authCode, extra = {}) => form('/oauth/token', { grant_type: 'authorization_code', client_id: client.client_id, code: authCode, redirect_uri: request.redirect_uri, code_verifier: verifier, ...extra });

  assert.equal((await exchange(await connect(['account']), { code_verifier: 'wrong' })).status, 400);
  const replayed = await connect(['account']);
  const stolen = await (await exchange(replayed)).json();
  assert.equal((await exchange(replayed)).status, 400);
  const mcp = (token) => fetch(`${BASE}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{}' });
  assert.equal((await mcp(stolen.access_token)).status, 401);
  step('codes need the right verifier and replaying one disconnects the app');

  const open = async (token) => {
    const session = new Client({ name: 'test', version: '1' });
    await session.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    return session;
  };
  const limited = await (await exchange(await connect(['drive.read']))).json();
  const readOnly = await open(limited.access_token);
  const names = (await readOnly.listTools()).tools.map((tool) => tool.name);
  assert.ok(names.includes('drive_list') && !names.includes('drive_upload') && !names.includes('vault_list'));
  assert.ok((await readOnly.callTool({ name: 'drive_upload', arguments: { name: 'x', text: 'x' } })).isError);
  step('an app only gets the tools that were approved');

  const first = await (await exchange(await connect(details.scopes.map((scope) => scope.id)))).json();
  const refreshed = await (await form('/oauth/token', { grant_type: 'refresh_token', client_id: client.client_id, refresh_token: first.refresh_token })).json();
  assert.ok(refreshed.access_token && refreshed.refresh_token !== first.refresh_token);
  const ai = await open(refreshed.access_token);
  const { tools } = await ai.listTools();
  const used = new Set();
  const call = async (name, args = {}, expectError = false) => {
    used.add(name);
    const result = await ai.callTool({ name, arguments: args });
    assert.equal(Boolean(result.isError), expectError, `${name}: ${JSON.stringify(result.content).slice(0, 400)}`);
    return expectError ? result.content[0].text : result.structuredContent || result.content;
  };
  step(`refresh rotates tokens, ${tools.length} tools available`);

  // --- Account ---
  assert.equal((await call('get_profile')).email, email);
  assert.equal((await call('list_sessions')).sessions.length, 1);
  assert.ok((await call('security_activity')).events.length > 0);
  await call('revoke_session', { session_id: 'a'.repeat(24) }, true);

  // --- Drive ---
  const folder = await call('drive_create_folder', { name: 'Reports' });
  const child = await call('drive_create_folder', { name: 'Child', parent_id: folder.id });
  const note = await call('drive_upload', { name: 'note.md', text: '# Hello\nworld', folder_id: folder.id });
  assert.equal((await call('drive_read_file', { file_id: note.id })).text, '# Hello\nworld');
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const image = await call('drive_upload', { name: 'pixel.png', base64: pixel });
  assert.equal((await call('drive_read_file', { file_id: image.id }))[0].type, 'image');
  for (const url of ['http://example.com/', 'https://127.0.0.1/', 'https://169.254.169.254/latest', 'https://[::1]/', 'https://localhost/']) {
    await call('drive_upload', { name: 'x', url }, true);
  }
  const upload = await call('drive_upload_link', { name: 'big "file".bin', size: 5, mime_type: 'application/zip' });
  await call('drive_finish_upload', { key: upload.key, name: 'big.bin' }, true);
  await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: 'bytes' });
  const big = await call('drive_finish_upload', { key: upload.key, name: 'big.bin' });
  assert.equal(big.size, 5);
  await call('drive_finish_upload', { key: `users/${'b'.repeat(24)}/secret`, name: 'x' }, true);
  assert.match((await call('drive_download_link', { file_id: big.id })).url, /^http/);
  assert.equal((await call('drive_search', { query: 'NOTE' })).files.length, 1);
  await call('drive_search', { query: '((((' });
  await call('drive_rename', { type: 'file', id: note.id, name: 'renamed.md' });
  await call('drive_move', { type: 'folder', id: folder.id, folder_id: child.id }, true);
  await call('drive_move', { type: 'file', id: note.id });
  assert.equal((await call('drive_list')).files.length, 3);
  const shared = await call('drive_share', { file_id: note.id, days: 1 });
  const shareToken = shared.url.split('/').at(-1);
  assert.equal((await api('GET', `/drive/public/${shareToken}`)).name, 'renamed.md');
  await call('drive_unshare', { file_id: note.id });
  await api('GET', `/drive/public/${shareToken}`, null, { status: 404 });
  await call('drive_delete_forever', { type: 'file', id: note.id }, true);
  await call('drive_trash', { type: 'file', id: note.id });
  await call('drive_restore', { type: 'file', id: note.id });
  await call('drive_trash', { type: 'file', id: note.id });
  await call('drive_delete_forever', { type: 'file', id: note.id });
  assert.equal(objects.size, 2);
  step('drive: every tool, plus blocked private URLs and other people\'s keys');

  // --- Vault, with the browser's side of the post-quantum key exchange ---
  assert.equal((await call('vault_status')).status, 'not set up');
  const encrypt = (data, key, iv = crypto.randomBytes(12)) => {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    return { iv, body: Buffer.concat([cipher.update(data), cipher.final(), cipher.getAuthTag()]).toString('base64') };
  };
  const salt = crypto.randomBytes(16);
  const vaultKey = crypto.pbkdf2Sync('master password', salt, 600_000, 32, 'sha256');
  const check = encrypt(JSON.stringify({ status: 'valid' }), vaultKey);
  await api('POST', '/vault/init', { salt: salt.toString('hex'), verifier: check.body, verifierIv: check.iv.toString('hex') }, { status: 201 });
  assert.match(await call('vault_list', {}, true), /\/ai\?open/);
  const openVault = async (key, permissions, status) => {
    const offer = await api('POST', '/vault/ai/key');
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(new Uint8Array(Buffer.from(offer.publicKey, 'base64')));
    const wrapped = encrypt(key, sharedSecret);
    return api('POST', '/vault/ai/open', { id: offer.id, cipherText: Buffer.from(cipherText).toString('base64'), iv: wrapped.iv.toString('base64'), wrapped: wrapped.body, minutes: 15, permissions }, { status });
  };
  await openVault(crypto.randomBytes(32), { read: true, write: true, delete: true }, 400);
  await openVault(vaultKey, { read: false, write: true, delete: false });
  const secret = (await call('generate_password', { length: 24 })).password;
  assert.equal(secret.length, 24);
  const login = await call('vault_create', { title: 'GitHub', fields: [{ label: 'Username', value: 'me' }, { label: 'Password', value: secret, type: 'password' }] });
  assert.ok(!JSON.stringify(await call('vault_list', { query: 'git' })).includes(secret));
  assert.match(await call('vault_get', { item_id: login.id }, true), /did not allow "read"/);
  await call('vault_delete', { item_id: login.id }, true);
  await openVault(vaultKey, { read: true, write: true, delete: true });
  await call('vault_update', { item_id: login.id, fields: [{ label: 'username', value: 'you' }], favorite: true });
  const item = await call('vault_get', { item_id: login.id });
  assert.deepEqual(item.fields.map((field) => field.value), ['you', secret]);
  step('vault: locked until approved, permissions enforced, wrong key refused');

  const link = await call('vault_share_link', { item_id: login.id });
  const linkPath = `/vault/links/${link.url.split('/').at(-1)}`;
  assert.equal((await api('GET', linkPath)).title, 'GitHub');
  const previous = lastCode();
  await api('POST', `${linkPath}/send`);
  const linkCode = await until(() => lastCode() !== previous && lastCode());
  await api('POST', `${linkPath}/verify`, { code: linkCode === '000000' ? '111111' : '000000' }, { status: 400 });
  assert.equal((await api('POST', `${linkPath}/verify`, { code: linkCode })).item.fields[1].value, secret);
  await api('POST', `${linkPath}/verify`, { code: linkCode }, { status: 410 });
  const spare = await call('vault_share_link', { item_id: login.id });
  await call('vault_revoke_link', { link_id: spare.link_id });
  await call('vault_delete', { item_id: login.id });
  assert.ok(!output.includes(secret));
  step('reveal links need the emailed code and work once');

  // --- Code ---

  assert.deepEqual(tools.map((tool) => tool.name).filter((name) => !used.has(name)), [], 'every tool was called');

  // --- Disconnect ---
  const { apps } = await api('GET', '/connect/apps');
  assert.equal(apps.length, 2);
  const all = apps[0].scopes;
  assert.deepEqual((await api('PATCH', `/connect/apps/${apps[0].id}`, { scopes: ['account'] })).scopes, ['account']);
  await api('PATCH', `/connect/apps/${apps[0].id}`, { scopes: all });
  assert.ok((await api('GET', '/connect/apps')).activity.length);
  for (const app of apps) await api('DELETE', `/connect/apps/${app.id}`);
  assert.equal((await mcp(refreshed.access_token)).status, 401);
  assert.equal((await form('/oauth/token', { grant_type: 'refresh_token', client_id: client.client_id, refresh_token: refreshed.refresh_token })).status, 400);
  step('disconnecting an app stops it immediately');

  const errors = output.match(/^.*(MCP tool|\/api\/.*Error|Unhandled).*$/gm);
  assert.equal(errors, null, errors?.join('\n'));
  console.log(`\nMCP server passed: ${tools.length} tools, all called.`);
} catch (error) {
  console.error('\nFAILED:', error, '\n--- server output ---\n', output.slice(-3000));
  process.exitCode = 1;
} finally {
  server.kill('SIGKILL');
  storage.close();
  process.exit();
}
