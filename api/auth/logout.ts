import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import { clearSessionCookie } from '../_lib/security.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, ['POST']);
    return;
  }

  res.setHeader('Set-Cookie', clearSessionCookie(req));
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { authenticated: false });
}
