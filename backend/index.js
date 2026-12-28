import http from 'node:http';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import connectDB from './config/db.js';
import { env, isProduction } from './config/env.js';
import { prepareData } from './config/startup.js';
import { errorHandler } from './lib/http.js';
import { ipLimit } from './lib/limiter.js';
import { mcpRouter } from './mcp/server.js';
import { requireAppHeader } from './middleware/auth.js';
import adminRoutes from './routes/adminRoutes.js';
import authRoutes from './routes/authRoutes.js';
import codeRoutes from './routes/codeRoutes.js';
import connectRoutes from './routes/connectRoutes.js';
import driveRoutes from './routes/driveRoutes.js';
import vaultRoutes from './routes/vaultRoutes.js';
import { attachLanguageServer } from './services/lsp/languageServerManager.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use((req, res, next) => {
  if (isProduction && !req.secure) return res.status(403).json({ message: 'HTTPS is required.' });
  res.set('Cache-Control', 'no-store');
  return next();
});

app.get(['/', '/health'], (req, res) => res.json({ status: 'ok' }));

// MCP clients use bearer tokens and their own CORS rules, so they are mounted before the cookie-based API.
app.use(mcpRouter);

app.use(ipLimit(600));
app.use('/api', cookieParser(), requireAppHeader, express.json({ limit: '1mb' }));
app.use('/api/auth', authRoutes);
app.use('/api/vault', vaultRoutes);
app.use('/api/drive', driveRoutes);
app.use('/api/code', codeRoutes);
app.use('/api/connect', connectRoutes);
app.use('/api/admin', adminRoutes);

app.use((req, res) => res.status(404).json({ message: 'Not found.' }));
app.use(errorHandler);

const server = http.createServer(app);
attachLanguageServer(server);

try {
  await connectDB();
  await prepareData();
} catch (error) {
  console.error('Could not start:', error.message);
  process.exit(1);
}
server.listen(env.port, '0.0.0.0', () => console.log(`API listening on port ${env.port}`));

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
