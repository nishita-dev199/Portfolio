-- Run this SQL in your Supabase project's SQL Editor

create extension if not exists pgcrypto;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  github_repo_id bigint unique,
  github_full_name text,
  title text not null,
  description text not null,
  image text not null,
  tags text[] not null default '{}',
  github text not null default '#',
  demo text not null default '#',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  display_order integer not null default 0,
  is_edited boolean not null default false,
  pushed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_status_order
  on public.projects (status, display_order asc, created_at desc);

create table if not exists public.webhook_deliveries (
  delivery_id text primary key,
  event text not null,
  received_at timestamptz not null default now()
);

-- Enable Row-Level Security so direct browser/anon queries can only ever read approved projects
alter table public.projects enable row level security;
alter table public.webhook_deliveries enable row level security;

drop policy if exists "Public can read approved projects" on public.projects;
create policy "Public can read approved projects"
  on public.projects
  for select
  to anon, authenticated
  using (status = 'approved');

-- Seed initial portfolio projects (idempotent by title check)
insert into public.projects (title, description, image, tags, github, demo, status, display_order, is_edited)
select
  'Real-time Chat & Notification System',
  'Real-time chat and notification system built for horizontal scaling — messages route across multiple backend instances via Redis Pub/Sub, load-balanced through Nginx and Docker. Presence tracking uses Redis TTL heartbeats instead of simple connect/disconnect flags.',
  'https://images.unsplash.com/photo-1557821552-17105176677c?w=800&q=80',
  array['React', 'Node.js', 'Redis', 'Socket.io', 'Nginx', 'Docker'],
  '#',
  '#',
  'approved',
  1,
  true
where not exists (
  select 1 from public.projects where title = 'Real-time Chat & Notification System'
);

insert into public.projects (github_full_name, title, description, image, tags, github, demo, status, display_order, is_edited)
select
  'nishita-dev199/MarketFolio',
  'MarketFolio: A Marketing Website',
  'A marketing website built with Next.js and MongoDB, with performance and SEO baked in from the start: parallax scroll effects and interactive UI without sacrificing load speed or search visibility. It also includes an admin dashboard with a rich-text blog editor — bold, italic, image uploads, and links; so blog posts can be written and published directly from the site, no code changes or redeploys needed, letting non-technical stakeholders publish directly.',
  'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&q=80',
  array['Next.js', 'JavaScript', 'MongoDB', 'Seo-Optimised'],
  'https://github.com/nishita-dev199/MarketFolio',
  '#',
  'approved',
  2,
  true
where not exists (
  select 1 from public.projects where github_full_name = 'nishita-dev199/MarketFolio' or title = 'MarketFolio: A Marketing Website'
);
