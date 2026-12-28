import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';

/**
 * Vault encryption. Everything happens in this browser: the server stores only AES-256-GCM ciphertext.
 * Changing the parameters or formats below would make existing vaults unreadable.
 */
const ITERATIONS = 600_000;

const toHex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/../g) || [], (byte) => parseInt(byte, 16));
const toBase64 = (buffer) => {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export const newSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

async function deriveBits(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(salt), iterations: ITERATIONS, hash: 'SHA-256' }, material, 256)
  );
}

// Not extractable: once imported, the key cannot be read back out, even by code on this page.
const importKey = (bits) => crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function deriveKey(password, salt) {
  const bits = await deriveBits(password, salt);
  const key = await importKey(bits);
  bits.fill(0);
  return key;
}

export async function encrypt(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data)));
  return { encryptedData: toBase64(body), iv: toHex(iv) };
}

export async function decrypt({ encryptedData, iv }, key) {
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(iv) }, key, fromBase64(encryptedData));
  return JSON.parse(new TextDecoder().decode(body));
}

export async function isRightKey(settings, key) {
  try {
    return (await decrypt({ encryptedData: settings.verifier, iv: settings.verifierIv }, key)).status === 'valid';
  } catch {
    return false;
  }
}

/**
 * Wrap the vault key for the server when the user lets an AI app in. HTTPS alone could be recorded now and
 * broken by a future quantum computer, so the key is also sealed with ML-KEM-768 (FIPS 203).
 */
export async function wrapVaultKey(password, settings, publicKey) {
  const bits = await deriveBits(password, settings.salt);
  try {
    if (!(await isRightKey(settings, await importKey(bits)))) return null;
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(fromBase64(publicKey));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(sharedSecret), bits);
    return { cipherText: toBase64(cipherText), iv: toBase64(iv), wrapped: toBase64(wrapped) };
  } finally {
    bits.fill(0);
  }
}

const SETS = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%^&*-_=+?'];

function randomIndex(max) {
  // Reject the uneven tail so that every character is equally likely.
  const limit = 256 - (256 % max);
  for (;;) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < limit) return byte % max;
  }
}

export function generatePassword(length = 20) {
  const all = SETS.join('');
  for (;;) {
    const password = Array.from({ length }, () => all[randomIndex(all.length)]).join('');
    if (SETS.every((set) => [...password].some((char) => set.includes(char)))) return password;
  }
}
