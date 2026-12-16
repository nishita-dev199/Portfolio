import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { readRawBody, sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import { verifyGithubSignature } from '../_lib/security.js';
import { getSupabaseAdmin } from '../_lib/supabase.js';
import {
  extractProjectFromRepo,
  fetchRepoEnrichment,
  type GithubRepoPayload,
} from '../_lib/github.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

interface GithubWebhookBody {
  action?: string;
  repository?: GithubRepoPayload & {
    owner?: { login?: string };
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, ['POST']);
    return;
  }

  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!webhookSecret) {
    sendJson(res, 500, { error: 'GITHUB_WEBHOOK_SECRET is not configured.' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody =
      req.body !== undefined && req.body !== null
        ? Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body))
        : await readRawBody(req);
  } catch {
    sendJson(res, 413, { error: 'Payload too large' });
    return;
  }

  const signature = req.headers['x-hub-signature-256'];
  const sigHeader = Array.isArray(signature) ? signature[0] : signature;

  if (!verifyGithubSignature(rawBody, sigHeader, webhookSecret)) {
    sendJson(res, 401, { error: 'Invalid webhook signature' });
    return;
  }

  const eventHeader = req.headers['x-github-event'];
  const event = Array.isArray(eventHeader) ? eventHeader[0] : eventHeader;

  if (event === 'ping') {
    sendJson(res, 200, { ok: true, pong: true });
    return;
  }

  if (event !== 'push' && event !== 'repository') {
    sendJson(res, 200, { ignored: true, reason: `Unsupported event: ${event ?? 'unknown'}` });
    return;
  }

  let payload: GithubWebhookBody;
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as GithubWebhookBody;
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON payload' });
    return;
  }

  if (event === 'repository' && payload.action && !['created', 'publicized', 'edited'].includes(payload.action)) {
    sendJson(res, 200, { ignored: true, reason: `Ignored repository action: ${payload.action}` });
    return;
  }

  const repo = payload.repository;
  if (!repo || !repo.id || !repo.full_name) {
    sendJson(res, 400, { error: 'Missing repository payload' });
    return;
  }

  if (repo.private || repo.fork || repo.archived) {
    sendJson(res, 200, { ignored: true, reason: 'Private, forked, or archived repository skipped' });
    return;
  }

  const allowedOwner = process.env.GITHUB_USERNAME?.trim().toLowerCase();
  const repoOwner = repo.owner?.login?.toLowerCase() ?? repo.full_name.split('/')[0]?.toLowerCase();
  if (allowedOwner && repoOwner && repoOwner !== allowedOwner) {
    sendJson(res, 200, { ignored: true, reason: 'Repository owner does not match GITHUB_USERNAME' });
    return;
  }

  const supabase = getSupabaseAdmin();

  // Deduplicate GitHub webhook deliveries (replay protection)
  const deliveryHeader = req.headers['x-github-delivery'];
  const deliveryId = Array.isArray(deliveryHeader) ? deliveryHeader[0] : deliveryHeader;
  if (deliveryId) {
    const { data: existingDelivery } = await supabase
      .from('webhook_deliveries')
      .select('delivery_id')
      .eq('delivery_id', deliveryId)
      .maybeSingle();

    if (existingDelivery) {
      sendJson(res, 200, { deduplicated: true, deliveryId });
      return;
    }

    await supabase.from('webhook_deliveries').insert({
      delivery_id: deliveryId,
      event: event ?? 'unknown',
    });
  }

  const enrichment = await fetchRepoEnrichment(repo.full_name);
  const fullRepo = enrichment.repo ?? repo;
  const draft = extractProjectFromRepo(fullRepo, enrichment.languages, enrichment.readmeText);

  const { data: existingProject, error: lookupError } = await supabase
    .from('projects')
    .select('id, is_edited, status')
    .eq('github_repo_id', draft.github_repo_id)
    .maybeSingle();

  if (lookupError) {
    sendJson(res, 500, { error: 'Database lookup failed' });
    return;
  }

  if (!existingProject) {
    const { error: insertError } = await supabase.from('projects').insert({
      github_repo_id: draft.github_repo_id,
      github_full_name: draft.github_full_name,
      title: draft.title,
      description: draft.description,
      image: draft.image,
      tags: draft.tags,
      github: draft.github,
      demo: draft.demo,
      status: 'pending',
      is_edited: false,
      pushed_at: draft.pushed_at,
    });

    if (insertError) {
      sendJson(res, 500, { error: 'Failed to save pending project' });
      return;
    }

    sendJson(res, 201, { created: true, status: 'pending', repo: draft.github_full_name });
    return;
  }

  // If the user already edited this project manually in /admin, preserve their curated fields
  const updateFields = existingProject.is_edited
    ? {
        pushed_at: draft.pushed_at,
        updated_at: new Date().toISOString(),
      }
    : {
        github_full_name: draft.github_full_name,
        title: draft.title,
        description: draft.description,
        image: draft.image,
        tags: draft.tags,
        github: draft.github,
        demo: draft.demo,
        pushed_at: draft.pushed_at,
        updated_at: new Date().toISOString(),
      };

  const { error: updateError } = await supabase
    .from('projects')
    .update(updateFields)
    .eq('id', existingProject.id);

  if (updateError) {
    sendJson(res, 500, { error: 'Failed to update existing project' });
    return;
  }

  sendJson(res, 200, {
    updated: true,
    preservedManualEdits: existingProject.is_edited,
    status: existingProject.status,
    repo: draft.github_full_name,
  });
}
