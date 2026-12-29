const kinds = (value) => [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) => kind.test(value)).length;
const isWeak = (value) => value.length < 10 || (value.length < 14 && kinds(value) < 3) || new Set(value).size < 6;

/** Which items need a new password, worked out on this device: item id → 'reused' or 'weak'. */
export function passwordHealth(items) {
  const used = new Map();
  for (const item of items) {
    for (const field of item.fields || []) {
      if (field.type !== 'password' || !field.value || !/pass/i.test(field.label)) continue;
      used.set(field.value, (used.get(field.value) || new Set()).add(item.id));
    }
  }
  const health = new Map();
  for (const [value, ids] of used) {
    for (const id of ids) {
      if (ids.size > 1) health.set(id, 'reused');
      else if (isWeak(value) && !health.has(id)) health.set(id, 'weak');
    }
  }
  return health;
}
