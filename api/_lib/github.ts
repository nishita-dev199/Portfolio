import { sanitizeTags, sanitizeUrl } from './security.js';

export const DEFAULT_COVER_IMAGE =
  process.env.DEFAULT_PROJECT_IMAGE ||
  'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&q=80';

export interface GithubRepoPayload {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  fork?: boolean;
  archived?: boolean;
  html_url: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  pushed_at?: string | null;
  default_branch?: string;
}

export interface ExtractedProjectDraft {
  github_repo_id: number;
  github_full_name: string;
  title: string;
  description: string;
  image: string;
  tags: string[];
  github: string;
  demo: string;
  pushed_at: string | null;
}

const BADGE_HOST_PATTERNS = [
  'shields.io',
  'img.shields.io',
  'badgen.net',
  'badge.fury.io',
  'travis-ci.org',
  'travis-ci.com',
  'codecov.io',
  'coveralls.io',
  'circleci.com',
  'github.com/',
  'komarev.com',
  'visitor-badge',
];

export function formatRepoTitle(repoName: string): string {
  return repoName
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function stripMarkdownFormatting(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links -> label
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1') // inline code
    .replace(/[*_~>#]+/g, '') // emphasis/blockquote/headings
    .replace(/<[^>]+>/g, '') // raw html tags
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractSummaryFromReadme(readmeText: string | null | undefined): string | null {
  if (!readmeText) {
    return null;
  }

  const lines = readmeText.split(/\r?\n/);
  const paragraphs: string[] = [];
  let current: string[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    // Skip headings, horizontal rules, HTML-only lines, or badge-only lines
    if (
      !line ||
      line.startsWith('#') ||
      line.startsWith('---') ||
      line.startsWith('===') ||
      line.startsWith('<') ||
      /^(\[!\[|!\[)/.test(line)
    ) {
      if (current.length > 0) {
        const cleaned = stripMarkdownFormatting(current.join(' '));
        if (cleaned.length >= 40) {
          paragraphs.push(cleaned);
          if (paragraphs.length >= 2) break;
        }
        current = [];
      }
      continue;
    }

    // Stop before typical boilerplate sections
    if (/^(installation|setup|getting started|license|contributing)/i.test(line)) {
      break;
    }

    current.push(line);
  }

  if (current.length > 0 && paragraphs.length < 2) {
    const cleaned = stripMarkdownFormatting(current.join(' '));
    if (cleaned.length >= 40) {
      paragraphs.push(cleaned);
    }
  }

  if (paragraphs.length === 0) {
    return null;
  }

  const combined = paragraphs.join('\n\n');
  return combined.length > 650 ? `${combined.slice(0, 647).trimEnd()}...` : combined;
}

export function extractPreviewImageFromReadme(
  readmeText: string | null | undefined,
  repoFullName: string,
  defaultBranch = 'main'
): string | null {
  if (!readmeText) {
    return null;
  }

  const candidates: string[] = [];

  // Markdown image syntax: ![alt](url)
  const mdRegex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdRegex.exec(readmeText)) !== null) {
    candidates.push(match[1]);
  }

  // HTML <img src="..."> syntax
  const htmlRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  while ((match = htmlRegex.exec(readmeText)) !== null) {
    candidates.push(match[1]);
  }

  for (const rawUrl of candidates) {
    const lower = rawUrl.toLowerCase();
    if (BADGE_HOST_PATTERNS.some((pattern) => lower.includes(pattern))) {
      continue;
    }
    if (lower.endsWith('.svg')) {
      continue;
    }

    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
      return sanitizeUrl(rawUrl, DEFAULT_COVER_IMAGE);
    }

    // Resolve relative repo image paths to raw.githubusercontent.com
    const cleanedPath = rawUrl.replace(/^\.?\//, '');
    if (cleanedPath && !cleanedPath.includes('..')) {
      return `https://raw.githubusercontent.com/${repoFullName}/${defaultBranch}/${cleanedPath}`;
    }
  }

  return null;
}

export function extractProjectFromRepo(
  repo: GithubRepoPayload,
  languages: Record<string, number> = {},
  readmeText?: string | null
): ExtractedProjectDraft {
  const title = formatRepoTitle(repo.name);

  const readmeSummary = extractSummaryFromReadme(readmeText);
  const rawDescription = repo.description?.trim() || '';
  let description = rawDescription;

  if (readmeSummary && (!rawDescription || readmeSummary.length > rawDescription.length + 30)) {
    description = rawDescription
      ? `${rawDescription}\n\n${readmeSummary}`
      : readmeSummary;
  }

  if (!description) {
    description = `Project repository ${repo.full_name} built and pushed on GitHub.`;
  }

  const topicTags = Array.isArray(repo.topics)
    ? repo.topics.map((t) => formatRepoTitle(t))
    : [];
  const languageTags = Object.keys(languages);
  if (repo.language && !languageTags.includes(repo.language)) {
    languageTags.unshift(repo.language);
  }

  const tags = sanitizeTags([...topicTags, ...languageTags]).slice(0, 6);

  const readmeImage = extractPreviewImageFromReadme(
    readmeText,
    repo.full_name,
    repo.default_branch || 'main'
  );

  return {
    github_repo_id: repo.id,
    github_full_name: repo.full_name,
    title,
    description,
    image: readmeImage || DEFAULT_COVER_IMAGE,
    tags: tags.length > 0 ? tags : ['GitHub'],
    github: sanitizeUrl(repo.html_url, '#'),
    demo: sanitizeUrl(repo.homepage, '#'),
    pushed_at: repo.pushed_at ?? new Date().toISOString(),
  };
}

function buildGithubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'nishita-portfolio-automation',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchRepoEnrichment(
  fullName: string,
  token = process.env.GITHUB_TOKEN
): Promise<{
  repo?: GithubRepoPayload;
  languages: Record<string, number>;
  readmeText: string | null;
}> {
  const headers = buildGithubHeaders(token);
  const baseUrl = `https://api.github.com/repos/${fullName}`;

  const [repoRes, langRes, readmeRes] = await Promise.allSettled([
    fetch(baseUrl, { headers }),
    fetch(`${baseUrl}/languages`, { headers }),
    fetch(`${baseUrl}/readme`, {
      headers: {
        ...headers,
        Accept: 'application/vnd.github.raw+json',
      },
    }),
  ]);

  let repo: GithubRepoPayload | undefined;
  if (repoRes.status === 'fulfilled' && repoRes.value.ok) {
    repo = (await repoRes.value.json()) as GithubRepoPayload;
  }

  let languages: Record<string, number> = {};
  if (langRes.status === 'fulfilled' && langRes.value.ok) {
    languages = (await langRes.value.json()) as Record<string, number>;
  }

  let readmeText: string | null = null;
  if (readmeRes.status === 'fulfilled' && readmeRes.value.ok) {
    readmeText = await readmeRes.value.text();
  }

  return { repo, languages, readmeText };
}

export async function fetchPublicUserRepos(
  username = process.env.GITHUB_USERNAME || 'nishita-dev199',
  token = process.env.GITHUB_TOKEN
): Promise<GithubRepoPayload[]> {
  const headers = buildGithubHeaders(token);
  const url = `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=owner&sort=pushed&per_page=30`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status} while fetching repositories.`);
  }
  const repos = (await res.json()) as GithubRepoPayload[];
  return repos.filter((r) => !r.private && !r.fork && !r.archived);
}
