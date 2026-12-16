import type { ApiRequest, ApiResponse } from './_lib/http.js';
import { sendJson, sendMethodNotAllowed } from './_lib/http.js';
import { getSupabaseAdmin, toPublicProject, type ProjectRow } from './_lib/supabase.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET') {
    sendMethodNotAllowed(res, ['GET']);
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('status', 'approved')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      sendJson(res, 500, { error: 'Failed to load projects.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const projects = ((data ?? []) as ProjectRow[]).map(toPublicProject);
    sendJson(res, 200, { projects });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Server configuration error';
    sendJson(res, 500, { error: message });
  }
}
