import crypto from 'node:crypto';

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const randomCode = () => crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/** For short values such as recovery codes, which could be guessed from a plain hash if the database leaked. */
export const keyedHash = (value, secret) => crypto.createHmac('sha256', secret).update(String(value)).digest('hex');

export function safeEqual(a, b) {
  return crypto.timingSafeEqual(
    crypto.createHash('sha256').update(String(a)).digest(),
    crypto.createHash('sha256').update(String(b)).digest()
  );
}

// AES-256-GCM with a key derived from a secret. Used for data the server must read back.
const deriveKey = (secret, purpose) => Buffer.from(crypto.hkdfSync('sha256', secret, 'daytoday', purpose, 32));

export function seal(value, secret, purpose) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret, purpose), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

export function unseal(sealed, secret, purpose) {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(secret, purpose), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
}
