import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import ProjectCard from '../ui/ProjectCard';
import { FALLBACK_PROJECTS, type Project } from '../../types/project';

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>(FALLBACK_PROJECTS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProjects() {
      try {
        const response = await fetch('/api/projects', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });

        if (!response.ok) {
          return;
        }

        const data = (await response.json()) as { projects?: Project[] };
        if (Array.isArray(data.projects) && data.projects.length > 0) {
          setProjects(data.projects);
        }
      } catch {
        // Keep FALLBACK_PROJECTS when running pure static `vite dev` or offline
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadProjects();
    return () => controller.abort();
  }, []);

  return (
    <section id="projects" className="py-24 px-6 md:px-12 relative font-inter">
      <div className="container mx-auto max-w-[1400px]">
        {/* Section Heading */}
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.5 }}
          className="mb-16 flex flex-col items-start"
        >
          <h2 className="text-4xl md:text-5xl font-black uppercase tracking-tighter text-white mb-4">
            Projects
          </h2>
          <div className="w-24 h-1.5 bg-purple-light rounded-full"></div>
        </motion.div>

        {/* Projects Grid */}
        <div
          className={`grid grid-cols-1 lg:grid-cols-2 gap-10 transition-opacity duration-300 ${
            loading ? 'opacity-90' : 'opacity-100'
          }`}
        >
          {projects.map((project, idx) => (
            <ProjectCard key={project.id ?? `${project.title}-${idx}`} project={project} index={idx} />
          ))}
        </div>
      </div>
    </section>
  );
}
