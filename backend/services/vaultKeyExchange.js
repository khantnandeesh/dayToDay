import crypto from 'node:crypto';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { HttpError } from '../lib/http.js';

/**
 * Post-quantum wrapping for the one long-lived secret that crosses the network: the vault key.
 *
 * HTTPS alone may rely on elliptic curves, so traffic recorded today could be opened by a future quantum
 * computer. The browser therefore encrypts the key to a single-use ML-KEM-768 (FIPS 203) public key inside
 * HTTPS, and an attacker has to break both. Everything else in the vault is already AES-256.
 */
const pending = new Map();
const MAX_AGE = 5 * 60_000;

export function offerKey(userId) {
  for (const [id, entry] of pending) {
    if (entry.expiresAt <= Date.now() || entry.userId === String(userId)) pending.delete(id);
  }
  const { publicKey, secretKey } = ml_kem768.keygen();
  const id = crypto.randomUUID();
  pending.set(id, { userId: String(userId), secretKey, expiresAt: Date.now() + MAX_AGE });
  return { id, publicKey: Buffer.from(publicKey).toString('base64') };
}

export function receiveKey(userId, { id, cipherText, iv, wrapped }) {
  const entry = pending.get(id);
  if (!entry || entry.userId !== String(userId) || entry.expiresAt <= Date.now()) {
    throw new HttpError(410, 'That request expired. Try again.');
  }
  pending.delete(id);
  try {
    const shared = ml_kem768.decapsulate(new Uint8Array(Buffer.from(cipherText, 'base64')), entry.secretKey);
    const data = Buffer.from(wrapped, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', shared, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(data.subarray(-16));
    const key = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
    if (key.length !== 32) throw new Error('Unexpected key length');
    return key;
  } catch {
    throw new HttpError(400, 'The vault key could not be read. Try again.');
  } finally {
    entry.secretKey.fill(0);
  }
}
