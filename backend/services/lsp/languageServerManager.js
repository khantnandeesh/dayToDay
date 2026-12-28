import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { randomToken } from '../../lib/crypto.js';

/**
 * Python autocomplete. Bridges a WebSocket to a Pyright process.
 *
 * The browser connects here directly (the site's proxy does not carry WebSockets), so it cannot send the
 * session cookie. It first asks for a single-use ticket over the normal API.
 */
const MAX_PROCESSES = 4;
const TICKET_MS = 60_000;
const pyright = path.join(path.dirname(createRequire(import.meta.url).resolve('pyright/package.json')), 'dist/pyright-langserver.js');

const tickets = new Map();
const sessions = new Map(); // userId -> WebSocket

export function issueTicket(userId) {
  for (const [key, entry] of tickets) if (entry.expiresAt <= Date.now()) tickets.delete(key);
  const ticket = randomToken();
  tickets.set(ticket, { userId: String(userId), expiresAt: Date.now() + TICKET_MS });
  return ticket;
}

function redeem(ticket) {
  const entry = tickets.get(ticket);
  tickets.delete(ticket);
  return entry && entry.expiresAt > Date.now() ? entry.userId : null;
}

function connect(ws, userId) {
  sessions.get(userId)?.close(1000, 'Opened in another tab');
  if (sessions.size >= MAX_PROCESSES && !sessions.has(userId)) return ws.close(1013, 'Autocomplete is busy');
  sessions.set(userId, ws);

  const child = spawn(process.execPath, ['--max-old-space-size=256', pyright, '--stdio'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { PATH: process.env.PATH, HOME: '/tmp' }, // none of the server's secrets
  });

  const stop = () => {
    clearInterval(heartbeat);
    child.kill('SIGKILL');
    if (sessions.get(userId) === ws) sessions.delete(userId);
  };
  // Also keeps the connection open through routers that drop idle sockets.
  let alive = true;
  const heartbeat = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    return ws.ping();
  }, 30_000);

  let buffer = Buffer.alloc(0);
  child.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(buffer.toString('utf8', 0, headerEnd))?.[1] || 0);
      const end = headerEnd + 4 + length;
      if (buffer.length < end) return;
      if (length && ws.readyState === ws.OPEN) ws.send(buffer.toString('utf8', headerEnd + 4, end));
      buffer = buffer.subarray(end);
    }
  });
  child.stdin.on('error', () => {});
  child.on('error', () => ws.close(1011, 'Autocomplete could not start'));
  child.on('exit', () => ws.close(1000));

  ws.on('message', (message) => {
    child.stdin.write(`Content-Length: ${message.length}\r\n\r\n`);
    child.stdin.write(message);
  });
  ws.on('pong', () => (alive = true));
  ws.on('close', stop);
  ws.on('error', stop);
  return undefined;
}

export function attachLanguageServer(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (request, socket, head) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    const userId = pathname === '/lsp' && redeem(searchParams.get('ticket'));
    if (!userId) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    return wss.handleUpgrade(request, socket, head, (ws) => connect(ws, userId));
  });
}
