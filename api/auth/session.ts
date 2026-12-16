import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import { isAdminAuthenticated } from '../_lib/security.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendMethodNotAllowed(res, ['GET']);
    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { authenticated: isAdminAuthenticated(req) });
}
