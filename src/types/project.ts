export type ProjectStatus = 'pending' | 'approved' | 'rejected';

export interface Project {
  id?: string;
  title: string;
  description: string;
  image: string;
  tags: string[];
  github: string;
  demo: string;
}

export interface AdminProject extends Project {
  id: string;
  github_repo_id: number | null;
  github_full_name: string | null;
  status: ProjectStatus;
  display_order: number;
  is_edited: boolean;
  pushed_at: string | null;
  created_at: string;
  updated_at: string;
}

export const FALLBACK_PROJECTS: Project[] = [
  {
    id: 'seed-1',
    title: 'Real-time Chat & Notification System',
    description:
      'Real-time chat and notification system built for horizontal scaling — messages route across multiple backend instances via Redis Pub/Sub, load-balanced through Nginx and Docker. Presence tracking uses Redis TTL heartbeats instead of simple connect/disconnect flags.',
    image: 'https://images.unsplash.com/photo-1557821552-17105176677c?w=800&q=80',
    tags: ['React', 'Node.js', 'Redis', 'Socket.io', 'Nginx', 'Docker'],
    github: '#',
    demo: '#',
  },
  {
    id: 'seed-2',
    title: 'MarketFolio: A Marketing Website',
    description:
      'A marketing website built with Next.js and MongoDB, with performance and SEO baked in from the start: parallax scroll effects and interactive UI without sacrificing load speed or search visibility. It also includes an admin dashboard with a rich-text blog editor — bold, italic, image uploads, and links; so blog posts can be written and published directly from the site, no code changes or redeploys needed, letting non-technical stakeholders publish directly.',
    image: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&q=80',
    tags: ['Next.js', 'JavaScript', 'MongoDB', 'Seo-Optimised'],
    github: 'https://github.com/nishita-dev199/MarketFolio',
    demo: '#',
  },
];
