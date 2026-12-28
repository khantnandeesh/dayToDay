import { FileText, Globe, KeyRound, Landmark, Wallet, Wifi } from 'lucide-react';

const text = (label, value = '') => ({ label, type: 'text', value });
const secret = (label) => ({ label, type: 'password', value: '' });
const long = (label) => ({ label, type: 'textarea', value: '' });

export const VAULT_TYPES = {
  website: { label: 'Website', icon: Globe, fields: [{ label: 'Website URL', type: 'url', value: '' }, text('Username/Email'), secret('Password')] },
  bank: { label: 'Bank account', icon: Landmark, fields: [text('Bank Name'), text('Account Number'), text('IFSC/Routing'), secret('Password')] },
  wifi: { label: 'Wi-Fi', icon: Wifi, fields: [text('Network Name (SSID)'), secret('Password'), text('Security Type', 'WPA2')] },
  wallet: { label: 'Crypto wallet', icon: Wallet, fields: [text('Wallet Name'), long('Seed Phrase'), secret('Private Key')] },
  note: { label: 'Secure note', icon: FileText, fields: [long('Content')] },
};

export function vaultTypes(custom = []) {
  return { ...VAULT_TYPES, ...Object.fromEntries(custom.map((entry) => [entry.id, { label: entry.label, icon: KeyRound, fields: entry.fields }])) };
}

export const typeOf = (types, id) => types[id] || { label: 'Other', icon: KeyRound, fields: [] };

/** Older items hide seed phrases in plain long-text fields, so go by name as well as type. */
export const isSecret = (field) => field.type === 'password' || /password|pin|cvv|seed|private key|secret/i.test(field.label);
