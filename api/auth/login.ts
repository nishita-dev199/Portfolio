import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { parseJsonBody, sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import {
  buildSessionCookie,
  checkLoginRateLimit,
  clearFailedLogins,
  createSessionToken,
  getClientIp,
  getSessionSecret,
  recordFailedLogin,
  verifyAdminPassword,
} from '../_lib/security.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, ['POST']);
    return;
  }

  const ip = getClientIp(req);
  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds ?? 900));
    sendJson(res, 429, { error: 'Too many login attempts. Please wait and try again.' });
    return;
  }

  let body: { password?: unknown };
  try {
    body = await parseJsonBody<{ password?: unknown }>(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body' });
    return;
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!verifyAdminPassword(password)) {
    recordFailedLogin(ip);
    sendJson(res, 401, { error: 'Invalid admin password' });
    return;
  }

  clearFailedLogins(ip);

  try {
    const secret = getSessionSecret();
    const token = createSessionToken(secret);
    res.setHeader('Set-Cookie', buildSessionCookie(req, token));
    res.setHeader('Cache-Control', 'no-store');
    sendJson(res, 200, { authenticated: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Session configuration error';
    sendJson(res, 500, { error: message });
  }
}
