/**
 * Vault keys that AI apps may use for a limited time.
 *
 * The browser derives the key from the master password and sends only the key, after the user picks
 * how long it lasts and what it allows. It is held in memory and never written to the database, so a
 * restart also ends access.
 */
const open = new Map();

export function openVault(userId, key, minutes, permissions) {
  const entry = { key, permissions, expiresAt: Date.now() + minutes * 60_000 };
  open.set(String(userId), entry);
  setTimeout(() => {
    if (open.get(String(userId)) === entry) closeVault(userId);
  }, minutes * 60_000).unref();
  return entry;
}

export function getOpenVault(userId) {
  const entry = open.get(String(userId));
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function closeVault(userId) {
  const entry = open.get(String(userId));
  if (!entry) return;
  entry.key.fill(0);
  open.delete(String(userId));
}
