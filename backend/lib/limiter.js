import rateLimit from 'express-rate-limit';
import { HttpError } from './http.js';

/** Counts events per account. In memory, which is enough for a single dyno. */
export function createLimiter({ max, minutes, message = 'Too many attempts. Try again later.' }) {
  const hits = new Map();
  const windowMs = minutes * 60_000;

  setInterval(() => {
    for (const [key, entry] of hits) if (entry.resetAt <= Date.now()) hits.delete(key);
  }, windowMs).unref();

  const current = (key) => {
    const entry = hits.get(String(key));
    return entry && entry.resetAt > Date.now() ? entry : null;
  };

  return {
    check(key) {
      if ((current(key)?.count || 0) >= max) throw new HttpError(429, message);
    },
    hit(key) {
      const entry = current(key) || { count: 0, resetAt: Date.now() + windowMs };
      entry.count += 1;
      hits.set(String(key), entry);
    },
    reset(key) {
      hits.delete(String(key));
    },
  };
}

/** Coarse per-address limit. Generous, because visitors arrive through a shared proxy address. */
export const ipLimit = (limit, minutes = 1) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Too many requests. Slow down and try again.' },
  });
