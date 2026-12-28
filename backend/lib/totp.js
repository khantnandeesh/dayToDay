import crypto from 'node:crypto';

// RFC 6238 time-based codes: SHA-1, 6 digits, 30 seconds. The defaults every authenticator app uses.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export function generateSecret() {
  return [...crypto.randomBytes(32)].map((byte) => ALPHABET[byte & 31]).join('');
}

function decodeBase32(text) {
  let bits = '';
  for (const char of text) bits += ALPHABET.indexOf(char).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
}

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = digest.at(-1) & 15;
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

export const currentStep = () => Math.floor(Date.now() / 1000 / STEP);

/** Returns the matching time step, or null. Accepts one step of clock drift and refuses reused steps. */
export function verifyTotp(secret, code, lastStep = 0) {
  if (!/^\d{6}$/.test(code)) return null;
  const now = currentStep();
  for (const step of [now, now - 1, now + 1]) {
    if (step > lastStep && crypto.timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) return step;
  }
  return null;
}

export const otpauthUrl = (secret, email) =>
  `otpauth://totp/${encodeURIComponent(`DayToDay:${email}`)}?secret=${secret}&issuer=DayToDay`;
