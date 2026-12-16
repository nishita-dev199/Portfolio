import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { parseJsonBody, sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import { DEFAULT_COVER_IMAGE } from '../_lib/github.js';
import {
  isValidStatus,
  requireAdmin,
  sanitizeTags,
  sanitizeUrl,
} from '../_lib/security.js';
import { getSupabaseAdmin } from '../_lib/supabase.js';

interface ProjectMutationBody {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  image?: unknown;
  tags?: unknown;
  github?: unknown;
  demo?: unknown;
  status?: unknown;
  display_order?: unknown;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!requireAdmin(req, res)) {
    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  const supabase = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      sendJson(res, 500, { error: 'Failed to load admin projects.' });
      return;
    }

    sendJson(res, 200, { projects: data ?? [] });
    return;
  }

  if (req.method === 'POST') {
    let body: ProjectMutationBody;
    try {
      body = await parseJsonBody<ProjectMutationBody>(req);
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON request body' });
      return;
    }

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const description =
      typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : '';

    if (!title || !description) {
      sendJson(res, 400, { error: 'Title and description are required.' });
      return;
    }

    const status = isValidStatus(body.status) ? body.status : 'approved';
    const displayOrder =
      typeof body.display_order === 'number' && Number.isFinite(body.display_order)
        ? Math.trunc(body.display_order)
        : 0;

    const { data, error } = await supabase
      .from('projects')
      .insert({
        title,
        description,
        image: sanitizeUrl(body.image, DEFAULT_COVER_IMAGE),
        tags: sanitizeTags(body.tags),
        github: sanitizeUrl(body.github, '#'),
        demo: sanitizeUrl(body.demo, '#'),
        status,
        display_order: displayOrder,
        is_edited: true,
      })
      .select('*')
      .single();

    if (error) {
      sendJson(res, 500, { error: 'Failed to create project.' });
      return;
    }

    sendJson(res, 201, { project: data });
    return;
  }

  if (req.method === 'PATCH') {
    let body: ProjectMutationBody;
    try {
      body = await parseJsonBody<ProjectMutationBody>(req);
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON request body' });
      return;
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      sendJson(res, 400, { error: 'Project id is required.' });
      return;
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    let contentModified = false;

    if (typeof body.title === 'string') {
      const trimmed = body.title.trim().slice(0, 140);
      if (!trimmed) {
        sendJson(res, 400, { error: 'Title cannot be empty.' });
        return;
      }
      updates.title = trimmed;
      contentModified = true;
    }

    if (typeof body.description === 'string') {
      const trimmed = body.description.trim().slice(0, 3000);
      if (!trimmed) {
        sendJson(res, 400, { error: 'Description cannot be empty.' });
        return;
      }
      updates.description = trimmed;
      contentModified = true;
    }

    if (body.image !== undefined) {
      updates.image = sanitizeUrl(body.image, DEFAULT_COVER_IMAGE);
      contentModified = true;
    }

    if (body.tags !== undefined) {
      updates.tags = sanitizeTags(body.tags);
      contentModified = true;
    }

    if (body.github !== undefined) {
      updates.github = sanitizeUrl(body.github, '#');
      contentModified = true;
    }

    if (body.demo !== undefined) {
      updates.demo = sanitizeUrl(body.demo, '#');
      contentModified = true;
    }

    if (body.status !== undefined) {
      if (!isValidStatus(body.status)) {
        sendJson(res, 400, { error: 'Invalid status value.' });
        return;
      }
      updates.status = body.status;
    }

    if (typeof body.display_order === 'number' && Number.isFinite(body.display_order)) {
      updates.display_order = Math.trunc(body.display_order);
    }

    if (contentModified) {
      updates.is_edited = true;
    }

    const { data, error } = await supabase
      .from('projects')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      sendJson(res, 500, { error: 'Failed to update project.' });
      return;
    }

    if (!data) {
      sendJson(res, 404, { error: 'Project not found.' });
      return;
    }

    sendJson(res, 200, { project: data });
    return;
  }

  if (req.method === 'DELETE') {
    const queryId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    let id = typeof queryId === 'string' ? queryId.trim() : '';

    if (!id) {
      try {
        const body = await parseJsonBody<{ id?: unknown }>(req);
        if (typeof body.id === 'string') {
          id = body.id.trim();
        }
      } catch {
        // Ignore parse error if no body
      }
    }

    if (!id) {
      sendJson(res, 400, { error: 'Project id is required.' });
      return;
    }

    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) {
      sendJson(res, 500, { error: 'Failed to delete project.' });
      return;
    }

    sendJson(res, 200, { deleted: true, id });
    return;
  }

  sendMethodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
}
