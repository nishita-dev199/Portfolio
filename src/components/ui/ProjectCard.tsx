import { useState } from 'react';
import { motion } from 'framer-motion';
import { ExternalLink } from 'lucide-react';
import { FaGithub } from 'react-icons/fa';
import type { Project } from '../../types/project';

const DEFAULT_FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&q=80';

interface ProjectCardProps {
  project: Project;
  index?: number;
  disableMotion?: boolean;
}

export default function ProjectCard({
  project,
  index = 0,
  disableMotion = false,
}: ProjectCardProps) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const imgSrc =
    !project.image || failedImageUrl === project.image
      ? DEFAULT_FALLBACK_IMAGE
      : project.image;

  const hasValidGithub = Boolean(project.github && project.github !== '#');
  const hasValidDemo = Boolean(project.demo && project.demo !== '#');

  const content = (
    <>
      {/* Subtle hover background decoration */}
      <div className="absolute -right-20 -bottom-20 w-64 h-64 bg-purple-light/5 rounded-full blur-3xl group-hover:bg-purple-light/10 transition-colors duration-500"></div>

      {/* Image Container */}
      <div className="relative w-full h-56 md:h-64 overflow-hidden rounded-[2rem] bg-white/10 z-10 flex-shrink-0">
        <img
          src={imgSrc}
          alt={project.title}
          onError={() => {
            if (project.image && failedImageUrl !== project.image) {
              setFailedImageUrl(project.image);
            }
          }}
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-surface-darker/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-6 backdrop-blur-[2px]">
          <a
            href={project.github || '#'}
            target={hasValidGithub ? '_blank' : undefined}
            rel={hasValidGithub ? 'noopener noreferrer' : undefined}
            aria-label={`${project.title} GitHub repository`}
            className="p-4 bg-white/5 backdrop-blur-md border border-white/10 text-white rounded-full hover:bg-purple-light hover:text-white transition-all transform translate-y-4 group-hover:translate-y-0 duration-300 shadow-xl"
          >
            <FaGithub size={24} />
          </a>
          <a
            href={project.demo || '#'}
            target={hasValidDemo ? '_blank' : undefined}
            rel={hasValidDemo ? 'noopener noreferrer' : undefined}
            aria-label={`${project.title} live demo`}
            className="p-4 bg-white/5 backdrop-blur-md border border-white/10 text-white rounded-full hover:bg-purple-light hover:text-white transition-all transform translate-y-4 group-hover:translate-y-0 duration-300 delay-75 shadow-xl"
          >
            <ExternalLink size={24} />
          </a>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col z-10">
        <h3 className="text-2xl md:text-3xl font-black text-white mb-4 tracking-tight">
          {project.title}
        </h3>

        <div className="text-white/70 mb-8 flex-1 leading-relaxed text-sm md:text-base space-y-4">
          {project.description.split('\n\n').map((para, pIdx) => (
            <p key={pIdx}>{para}</p>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 md:gap-3 mt-auto">
          {project.tags.map((tag, i) => (
            <span
              key={`${tag}-${i}`}
              className="px-3 py-1.5 md:px-4 md:py-2 text-xs md:text-sm font-bold bg-purple-light/10 text-purple-light border border-purple-light/20 shadow-[0_0_10px_rgba(159,122,234,0.1)] rounded-full hover:bg-purple-light/20 transition-colors cursor-default"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </>
  );

  if (disableMotion) {
    return (
      <div className="glass-card p-6 md:p-8 border border-purple-light/10 hover:border-purple-light/30 transition-all duration-300 group flex flex-col h-full relative overflow-hidden gap-6">
        {content}
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 100 }}
      whileInView={{ opacity: 1, y: 0, transition: { duration: 0.6, delay: index * 0.1 } }}
      whileHover={{ scale: 1.02, y: -8, transition: { duration: 0.3 } }}
      viewport={{ once: true, margin: '-100px' }}
      className="glass-card p-6 md:p-8 border border-purple-light/10 hover:border-purple-light/30 transition-all duration-300 group flex flex-col h-full relative overflow-hidden gap-6"
    >
      {content}
    </motion.div>
  );
}
