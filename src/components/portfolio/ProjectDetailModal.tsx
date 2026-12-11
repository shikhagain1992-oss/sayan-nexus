import React, { useEffect } from 'react';
import { X, ExternalLink, Github, CheckCircle2, Layers } from 'lucide-react';
import type { PortfolioProject } from '../../types/nexus';
import { sanitizeExternalUrl } from '../../utils/nexusLogic';

interface ProjectDetailModalProps {
  project: PortfolioProject | null;
  onClose: () => void;
}

export function ProjectDetailModal({ project, onClose }: ProjectDetailModalProps) {
  useEffect(() => {
    if (!project) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, onClose]);

  if (!project) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Media Header */}
        <div className="relative h-56 sm:h-72 bg-[#060B18] overflow-hidden">
          {project.image ? (
            <img
              src={project.image}
              alt={project.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1324] via-[#0F1E3A] to-[#060B18] p-8 text-center">
              <Layers className="w-10 h-10 text-[#0A84FF] mb-3" />
              <p className="text-sm text-slate-300 max-w-md">{project.tagline}</p>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project details"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/80 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="absolute bottom-5 left-6 right-6">
            <p className="text-xs text-slate-300 mb-1">
              {project.category} · {project.status}
            </p>
            <h2 id="project-modal-title" className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {project.name}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 max-h-[65vh] overflow-y-auto space-y-6">
          <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">
            {project.description}
          </p>

          <div>
            <h3 className="text-sm font-semibold text-[#0B1324] dark:text-white mb-2">
              Technologies Used
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 font-mono">
              {project.technologies.join(' · ')}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-[#0B1324] dark:text-white mb-3">
                Key Features
              </h3>
              <ul className="space-y-2.5">
                {project.features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#0B1324] dark:text-white mb-3">
                Architecture Highlights
              </h3>
              <ul className="space-y-2.5">
                {project.architectureHighlights.map((item, idx) => (
                  <li key={idx} className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    — {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            {sanitizeExternalUrl(project.githubUrl) && (
              <a
                href={sanitizeExternalUrl(project.githubUrl)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1324] dark:bg-white text-white dark:text-[#0B1324] text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <Github className="w-4 h-4" />
                <span>GitHub Repository</span>
              </a>
            )}
            {sanitizeExternalUrl(project.liveUrl) && (
              <a
                href={sanitizeExternalUrl(project.liveUrl)!}
                onClick={(e) => {
                  if (project.liveUrl.startsWith('#')) {
                    e.preventDefault();
                    onClose();
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#0B1324] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Interactive Preview</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
