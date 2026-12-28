import dotenv from 'dotenv';

dotenv.config();

const read = (name) => process.env[name]?.trim() || '';

const origin = (value) => {
  if (!value) return '';
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).origin;
  } catch {
    return '';
  }
};

// Shipped in earlier versions of this public repository, so it is not a secret.
const PUBLISHED_SECRET = 'nandeesh-admin-daytoday-secret-jwt-key-2026';
const secret = read('JWT_SECRET');

export const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.DYNO);

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: read('MONGODB_URI'),
  frontendUrl: origin(read('FRONTEND_URL')) || (isProduction ? 'https://nandeesh.dev' : 'http://localhost:3000'),
  publicUrl: origin(read('MCP_PUBLIC_URL')) || origin(read('BACKEND_URL')),
  // Used only to encrypt authenticator secrets at rest. Sessions are random tokens.
  appSecret: secret && secret !== PUBLISHED_SECRET ? secret : isProduction ? '' : 'local-development-only',
  maxSessionHours: Number(read('MAX_SESSION_DURATION')) || 24 * 30,
  mcp: {
    clientId: read('MCP_CLIENT_ID'),
    clientSecret: read('MCP_CLIENT_SECRET'),
    userId: read('MCP_OAUTH_USER_ID'),
    redirectUris: read('MCP_ALLOWED_REDIRECT_URIS').split(',').map((uri) => uri.trim()).filter(Boolean),
  },
  r2: {
    endpoint: read('R2_ENDPOINT'),
    region: read('R2_REGION') || 'auto',
    bucket: read('R2_BUCKET'),
    accessKeyId: read('R2_ACCESS_KEY_ID'),
    secretAccessKey: read('R2_SECRET_ACCESS_KEY'),
  },
};
