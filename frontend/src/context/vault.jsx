/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { decrypt, deriveKey, encrypt, isRightKey, newSalt, wrapVaultKey } from '@/lib/vault-crypto';
import { vaultTypes } from '@/lib/vault-types';

const VaultContext = createContext(null);
export const useVault = () => useContext(VaultContext);

const AUTO_LOCK = 10 * 60_000;
const payload = ({ title, fields, tags, notes }) => ({ title, fields, tags, notes });

/** Holds the key and decrypted items in memory only. Mounted while signed in, so signing out clears it. */
export function VaultProvider({ children }) {
  const [key, setKey] = useState(null);
  const [items, setItems] = useState([]);
  const [custom, setCustom] = useState([]);

  const lock = useCallback(() => {
    setKey(null);
    setItems([]);
  }, []);

  useEffect(() => {
    if (!key) return undefined;
    // Compare clock times rather than trust one long timer, which stops while a laptop sleeps.
    let last = Date.now();
    const active = () => (last = Date.now());
    const check = () => Date.now() - last > AUTO_LOCK && lock();
    const events = ['pointerdown', 'keydown'];
    events.forEach((name) => window.addEventListener(name, active));
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 15_000);
    return () => {
      events.forEach((name) => window.removeEventListener(name, active));
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [key, lock]);

  const unlock = useCallback(async (password) => {
    const vault = await api.get('/vault');
    const candidate = await deriveKey(password, vault.salt);
    if (!(await isRightKey(vault, candidate))) return false;
    setItems(
      await Promise.all(
        vault.items.map(async (item) => {
          try {
            return { ...item, ...(await decrypt(item, candidate)), id: item.id };
          } catch {
            return { ...item, title: 'Could not be decrypted', fields: [], tags: [], broken: true };
          }
        })
      )
    );
    setCustom(vault.customTemplates);
    setKey(candidate);
    return true;
  }, []);

  const create = useCallback(async (password) => {
    const salt = newSalt();
    const fresh = await deriveKey(password, salt);
    const verifier = await encrypt({ status: 'valid' }, fresh);
    await api.post('/vault/init', { salt, verifier: verifier.encryptedData, verifierIv: verifier.iv });
    setItems([]);
    setKey(fresh);
  }, []);

  const save = useCallback(
    async (item) => {
      const sealed = await encrypt(payload(item), key);
      const { item: saved } = await api.post('/vault/items', { ...(item.id && { id: item.id }), type: item.type, isFavorite: Boolean(item.isFavorite), ...sealed });
      const next = { ...saved, ...payload(item) };
      setItems((current) => [next, ...current.filter((entry) => entry.id !== next.id)]);
      return next;
    },
    [key]
  );

  const remove = useCallback(async (id) => {
    await api.delete(`/vault/items/${id}`);
    setItems((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const saveTemplate = useCallback(async (label, fields) => {
    const id = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 4)}`;
    const blank = fields.map((field) => ({ label: field.label, type: field.type, value: '' }));
    setCustom((await api.post('/vault/templates', { id, label, fields: blank })).customTemplates);
  }, []);

  const value = useMemo(
    () => ({ unlocked: Boolean(key), items, types: vaultTypes(custom), unlock, create, lock, save, remove, saveTemplate }),
    [key, items, custom, unlock, create, lock, save, remove, saveTemplate]
  );
  return <VaultContext value={value}>{children}</VaultContext>;
}

/** Returns false when the master password is wrong. */
export async function openForAi(password, minutes, permissions) {
  const [vault, offer] = await Promise.all([api.get('/vault'), api.post('/vault/ai/key')]);
  const sealed = await wrapVaultKey(password, vault, offer.publicKey);
  if (!sealed) return false;
  return api.post('/vault/ai/open', { id: offer.id, ...sealed, minutes, permissions });
}
