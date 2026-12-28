import { COOKIE, clearSessionCookie, findSession } from '../services/sessions.js';
import { HttpError, handle } from '../lib/http.js';

export const protect = handle(async (req, res, next) => {
  const session = await findSession(req.cookies[COOKIE]);
  if (!session) {
    if (req.cookies[COOKIE]) clearSessionCookie(res);
    throw new HttpError(401, 'Sign in to continue.');
  }
  req.session = session;
  req.user = session.userId;
  next();
});

export const requireAdmin = (req, res, next) =>
  next(req.user?.role === 'admin' ? undefined : new HttpError(403, 'Admins only.'));

/**
 * Cross-site request forgery guard. Browsers cannot add a custom header to a cross-site request
 * without a CORS preflight, and this API never approves one. SameSite=Lax cookies are the first layer.
 */
export const requireAppHeader = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.headers['x-requested-with'] === 'daytoday') return next();
  return next(new HttpError(403, 'Request blocked.'));
};
