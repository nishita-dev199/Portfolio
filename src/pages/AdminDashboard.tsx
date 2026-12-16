import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  EyeOff,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { FaGithub } from 'react-icons/fa';
import ProjectCard from '../components/ui/ProjectCard';
import type { AdminProject, ProjectStatus } from '../types/project';

type FilterTab = 'pending' | 'approved' | 'rejected' | 'all';

interface EditorState {
  id?: string;
  title: string;
  description: string;
  image: string;
  tagsText: string;
  github: string;
  demo: string;
  status: ProjectStatus;
  display_order: number;
}

const EMPTY_EDITOR: EditorState = {
  title: '',
  description: '',
  image: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&q=80',
  tagsText: 'React, TypeScript',
  github: 'https://github.com/nishita-dev199/',
  demo: '#',
  status: 'approved',
  display_order: 0,
};

function parseTagsText(tagsText: string): string[] {
  return tagsText
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

const STATUS_BADGES: Record<ProjectStatus, { label: string; className: string }> = {
  pending: {
    label: 'Pending Review',
    className: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  },
  approved: {
    label: 'Live on Site',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
  rejected: {
    label: 'Hidden',
    className: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  },
};

export default function AdminDashboard() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<FilterTab>('pending');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);

  const loadProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const res = await fetch('/api/admin/projects', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });

      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }

      const data = (await res.json()) as { projects?: AdminProject[]; error?: string };
      if (!res.ok) {
        setBanner({ type: 'error', text: data.error || 'Failed to load projects.' });
        return;
      }

      setProjects(data.projects ?? []);
    } catch {
      setBanner({
        type: 'error',
        text: 'API unreachable. Deploy on Vercel or run `vercel dev` to use the Admin backend locally.',
      });
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    async function checkSession() {
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const data = (await res.json()) as { authenticated?: boolean };
          const isAuthed = Boolean(data.authenticated);
          setAuthenticated(isAuthed);
          if (isAuthed) {
            await loadProjects();
          }
        }
      } catch {
        setAuthError('Could not reach /api/auth/session. Run via `vercel dev` or deploy to Vercel.');
      } finally {
        setAuthLoading(false);
      }
    }

    void checkSession();
  }, [loadProjects]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        authenticated?: boolean;
        error?: string;
      };

      if (!res.ok || !data.authenticated) {
        setAuthError(data.error || 'Login failed.');
        return;
      }

      setPassword('');
      setAuthenticated(true);
      await loadProjects();
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setAuthenticated(false);
    setProjects([]);
    setEditor(null);
  }

  async function handleSyncGithub() {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await res.json().catch(() => ({}))) as {
        addedCount?: number;
        scannedCount?: number;
        error?: string;
      };

      if (!res.ok) {
        setBanner({ type: 'error', text: data.error || 'GitHub sync failed.' });
        return;
      }

      setBanner({
        type: 'success',
        text: `Scanned ${data.scannedCount ?? 0} public repositories and queued ${data.addedCount ?? 0} new project(s) for review.`,
      });
      await loadProjects();
      if ((data.addedCount ?? 0) > 0) {
        setActiveTab('pending');
      }
    } catch {
      setBanner({ type: 'error', text: 'Failed to reach /api/admin/sync.' });
    } finally {
      setSyncing(false);
    }
  }

  async function updateStatus(project: AdminProject, nextStatus: ProjectStatus) {
    setBusyId(project.id);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/projects', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: project.id, status: nextStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        project?: AdminProject;
        error?: string;
      };

      if (!res.ok || !data.project) {
        setBanner({ type: 'error', text: data.error || 'Status update failed.' });
        return;
      }

      setProjects((prev) => prev.map((p) => (p.id === project.id ? data.project! : p)));
      setBanner({
        type: 'success',
        text:
          nextStatus === 'approved'
            ? `"${project.title}" is now live on your portfolio.`
            : `"${project.title}" moved to ${nextStatus}.`,
      });
    } catch {
      setBanner({ type: 'error', text: 'Failed to update project status.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(project: AdminProject) {
    if (!window.confirm(`Permanently delete "${project.title}"?`)) {
      return;
    }

    setBusyId(project.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/projects?id=${encodeURIComponent(project.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setBanner({ type: 'error', text: data.error || 'Delete failed.' });
        return;
      }

      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      setBanner({ type: 'success', text: `Deleted "${project.title}".` });
    } catch {
      setBanner({ type: 'error', text: 'Failed to delete project.' });
    } finally {
      setBusyId(null);
    }
  }

  async function saveEditor(overrideStatus?: ProjectStatus) {
    if (!editor) return;
    setSaving(true);
    setBanner(null);

    const payload = {
      id: editor.id,
      title: editor.title.trim(),
      description: editor.description.trim(),
      image: editor.image.trim(),
      tags: parseTagsText(editor.tagsText),
      github: editor.github.trim() || '#',
      demo: editor.demo.trim() || '#',
      status: overrideStatus ?? editor.status,
      display_order: Number(editor.display_order) || 0,
    };

    try {
      const isNew = !editor.id;
      const res = await fetch('/api/admin/projects', {
        method: isNew ? 'POST' : 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        project?: AdminProject;
        error?: string;
      };

      if (!res.ok || !data.project) {
        setBanner({ type: 'error', text: data.error || 'Could not save project.' });
        return;
      }

      setProjects((prev) =>
        isNew
          ? [data.project!, ...prev]
          : prev.map((p) => (p.id === data.project!.id ? data.project! : p))
      );
      setEditor(null);
      setBanner({
        type: 'success',
        text:
          payload.status === 'approved'
            ? `Saved and published "${data.project.title}".`
            : `Saved "${data.project.title}".`,
      });
    } catch {
      setBanner({ type: 'error', text: 'Network error while saving project.' });
    } finally {
      setSaving(false);
    }
  }

  function openEditorFor(project: AdminProject) {
    setEditor({
      id: project.id,
      title: project.title,
      description: project.description,
      image: project.image,
      tagsText: project.tags.join(', '),
      github: project.github,
      demo: project.demo,
      status: project.status,
      display_order: project.display_order ?? 0,
    });
  }

  const counts = useMemo(() => {
    return {
      pending: projects.filter((p) => p.status === 'pending').length,
      approved: projects.filter((p) => p.status === 'approved').length,
      rejected: projects.filter((p) => p.status === 'rejected').length,
      all: projects.length,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    if (activeTab === 'all') return projects;
    return projects.filter((p) => p.status === activeTab);
  }, [projects, activeTab]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className="glass-card p-8 text-white/80 font-medium">Checking admin session...</div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 py-16">
        <div className="glass-card w-full max-w-md p-8 border border-purple-light/20">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 rounded-xl bg-purple-light/15 text-purple-light border border-purple-light/30">
              <Lock size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight">Portfolio Admin</h1>
              <p className="text-sm text-white/60">Approve or edit GitHub projects before they go live</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-sm font-semibold text-white/80 mb-2">
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your admin password"
                className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/15 text-white placeholder-white/40 focus:outline-none focus:border-purple-light"
              />
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-sm">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full glass-button py-3 font-bold text-sm cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Signing in...' : 'Unlock Review Panel'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-white/10 flex justify-center">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-purple-light transition-colors"
            >
              <ArrowLeft size={16} /> Back to Portfolio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-6 md:px-12 py-10 font-inter">
      <div className="container mx-auto max-w-[1400px] space-y-8">
        {/* Top Bar */}
        <header className="glass-card p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border border-purple-light/20">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-purple-light hover:underline"
              >
                <ArrowLeft size={14} /> View Live Portfolio
              </Link>
            </div>
            <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">
              GitHub Project Review Panel
            </h1>
            <p className="text-sm text-white/65">
              New GitHub pushes land in Pending Review. Edit details, preview the card, and approve to publish.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSyncGithub}
              disabled={syncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={16} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing GitHub...' : 'Sync GitHub Repos'}
            </button>

            <button
              type="button"
              onClick={() => setEditor({ ...EMPTY_EDITOR })}
              className="inline-flex items-center gap-2 px-4 py-2.5 glass-button text-sm font-bold cursor-pointer"
            >
              <Plus size={16} /> Add Project
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-rose-200 text-sm font-bold transition-colors cursor-pointer"
            >
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        </header>

        {banner && (
          <div
            className={`p-4 rounded-xl border text-sm font-medium flex items-center justify-between gap-4 ${
              banner.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="text-white/70 hover:text-white">
              <X size={16} />
            </button>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-3">
          {(
            [
              { id: 'pending', label: 'Pending Review' },
              { id: 'approved', label: 'Live on Site' },
              { id: 'rejected', label: 'Hidden' },
              { id: 'all', label: 'All Projects' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-full text-sm font-bold border transition-all cursor-pointer ${
                  active
                    ? 'bg-purple-light text-white border-purple-light shadow-[0_0_16px_rgba(153,126,234,0.35)]'
                    : 'bg-white/5 text-white/75 border-white/10 hover:border-purple-light/40'
                }`}
              >
                {tab.label} ({counts[tab.id]})
              </button>
            );
          })}
        </div>

        {/* Project List */}
        {loadingProjects ? (
          <div className="glass-card p-12 text-center text-white/70">Loading projects...</div>
        ) : filteredProjects.length === 0 ? (
          <div className="glass-card p-12 text-center space-y-3">
            <p className="text-lg font-bold text-white">No projects in this queue</p>
            <p className="text-sm text-white/60">
              {activeTab === 'pending'
                ? 'Push a repository on GitHub or click "Sync GitHub Repos" above to pull projects for review.'
                : 'Switch tabs or add a project to view items here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {filteredProjects.map((project) => {
              const badge = STATUS_BADGES[project.status];
              const isBusy = busyId === project.id;

              return (
                <div key={project.id} className="space-y-3 flex flex-col">
                  {/* Admin Control Bar */}
                  <div className="glass px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`px-2.5 py-1 text-xs font-bold rounded-full border ${badge.className}`}>
                        {badge.label}
                      </span>
                      {project.github_full_name && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-white/65 truncate">
                          <FaGithub size={13} /> {project.github_full_name}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {project.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateStatus(project, 'approved')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Check size={14} /> Approve & Publish
                        </button>
                      )}

                      {project.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateStatus(project, 'rejected')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <EyeOff size={14} /> Hide
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditorFor(project)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Pencil size={14} /> Edit
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(project)}
                        aria-label={`Delete ${project.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Exact Website Card Preview */}
                  <div className="flex-1">
                    <ProjectCard project={project} disableMotion />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit & Live Preview Modal */}
      {editor && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 md:p-8 overflow-y-auto">
          <div className="glass-card w-full max-w-6xl p-6 md:p-8 border border-purple-light/30 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
              <div>
                <h2 className="text-2xl font-black text-white">
                  {editor.id ? 'Edit & Preview Project Card' : 'Add New Project Card'}
                </h2>
                <p className="text-sm text-white/60">
                  Changes preview in real time on the right using your exact portfolio card layout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/75 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Form */}
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Project Title
                  </label>
                  <input
                    type="text"
                    value={editor.title}
                    onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Description (blank line creates new paragraph)
                  </label>
                  <textarea
                    rows={5}
                    value={editor.description}
                    onChange={(e) => setEditor({ ...editor, description: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Cover Image URL (https://...)
                  </label>
                  <input
                    type="url"
                    value={editor.image}
                    onChange={(e) => setEditor({ ...editor, image: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                    Tech Stack Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={editor.tagsText}
                    onChange={(e) => setEditor({ ...editor, tagsText: e.target.value })}
                    placeholder="React, TypeScript, Supabase"
                    className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                      GitHub Repo URL
                    </label>
                    <input
                      type="text"
                      value={editor.github}
                      onChange={(e) => setEditor({ ...editor, github: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                      Live Demo URL
                    </label>
                    <input
                      type="text"
                      value={editor.demo}
                      onChange={(e) => setEditor({ ...editor, demo: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                      Status
                    </label>
                    <select
                      value={editor.status}
                      onChange={(e) =>
                        setEditor({ ...editor, status: e.target.value as ProjectStatus })
                      }
                      className="w-full px-4 py-2.5 rounded-xl bg-black/60 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                    >
                      <option value="pending">Pending Review</option>
                      <option value="approved">Live on Site</option>
                      <option value="rejected">Hidden</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                      Display Order
                    </label>
                    <input
                      type="number"
                      value={editor.display_order}
                      onChange={(e) =>
                        setEditor({ ...editor, display_order: Number(e.target.value) || 0 })
                      }
                      className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/15 text-white focus:outline-none focus:border-purple-light"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-4">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveEditor()}
                    className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>

                  {editor.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => saveEditor('approved')}
                      className="px-5 py-2.5 glass-button font-bold text-sm cursor-pointer disabled:opacity-50"
                    >
                      Save & Publish Live
                    </button>
                  )}
                </div>
              </div>

              {/* Live Card Preview */}
              <div className="space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-purple-light">
                  Live Portfolio Card Preview
                </span>
                <ProjectCard
                  disableMotion
                  project={{
                    title: editor.title || 'Project Title',
                    description: editor.description || 'Project description preview...',
                    image: editor.image,
                    tags: parseTagsText(editor.tagsText),
                    github: editor.github || '#',
                    demo: editor.demo || '#',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
