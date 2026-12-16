import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ProjectStatus } from './security.js';

export interface ProjectRow {
  id: string;
  github_repo_id: number | null;
  github_full_name: string | null;
  title: string;
  description: string;
  image: string;
  tags: string[];
  github: string;
  demo: string;
  status: ProjectStatus;
  display_order: number;
  is_edited: boolean;
  pushed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicProjectDTO {
  id: string;
  title: string;
  description: string;
  image: string;
  tags: string[];
  github: string;
  demo: string;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.');
  }

  cachedClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

export function toPublicProject(row: ProjectRow): PublicProjectDTO {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    image: row.image,
    tags: Array.isArray(row.tags) ? row.tags : [],
    github: row.github,
    demo: row.demo,
  };
}
