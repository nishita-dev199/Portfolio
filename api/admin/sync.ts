import type { ApiRequest, ApiResponse } from '../_lib/http.js';
import { sendJson, sendMethodNotAllowed } from '../_lib/http.js';
import {
  extractProjectFromRepo,
  fetchPublicUserRepos,
  fetchRepoEnrichment,
} from '../_lib/github.js';
import { requireAdmin } from '../_lib/security.js';
import { getSupabaseAdmin } from '../_lib/supabase.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendMethodNotAllowed(res, ['POST']);
    return;
  }

  if (!requireAdmin(req, res)) {
    return;
  }

  res.setHeader('Cache-Control', 'no-store');

  try {
    const username = process.env.GITHUB_USERNAME || 'nishita-dev199';
    const repos = await fetchPublicUserRepos(username);
    const supabase = getSupabaseAdmin();

    const { data: existingRows, error: existingError } = await supabase
      .from('projects')
      .select('github_repo_id, github_full_name');

    if (existingError) {
      sendJson(res, 500, { error: 'Failed to query existing projects.' });
      return;
    }

    const existingIds = new Set<number>();
    const existingNames = new Set<string>();
    for (const row of existingRows ?? []) {
      if (typeof row.github_repo_id === 'number') {
        existingIds.add(row.github_repo_id);
      }
      if (typeof row.github_full_name === 'string') {
        existingNames.add(row.github_full_name.toLowerCase());
      }
    }

    const newRepos = repos.filter(
      (repo) =>
        !existingIds.has(repo.id) &&
        !existingNames.has(repo.full_name.toLowerCase())
    );

    const insertedTitles: string[] = [];

    // Limit enrichment batch to avoid Vercel function timeout on large accounts
    for (const repo of newRepos.slice(0, 12)) {
      const enrichment = await fetchRepoEnrichment(repo.full_name);
      const draft = extractProjectFromRepo(
        enrichment.repo ?? repo,
        enrichment.languages,
        enrichment.readmeText
      );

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

      if (!insertError) {
        insertedTitles.push(draft.title);
      }
    }

    sendJson(res, 200, {
      scannedCount: repos.length,
      addedCount: insertedTitles.length,
      addedTitles: insertedTitles,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'GitHub sync failed';
    sendJson(res, 500, { error: message });
  }
}
