import React, { useEffect } from 'react';
import { X, Printer } from 'lucide-react';
import {
  CERTIFICATIONS_LIST,
  EDUCATION_JOURNEY,
  EXPERIENCE_TIMELINE,
  PORTFOLIO_PROJECTS,
  SKILLS_GROUPS,
} from '../../data/portfolioData';

interface ResumeModalProps {
  open: boolean;
  onClose: () => void;
}

export function ResumeModal({ open, onClose }: ResumeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 no-print">
          <h2 id="resume-modal-title" className="text-lg font-semibold text-[#0B1324] dark:text-white">
            Curriculum Vitae — Sayan Gain
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close resume preview"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-10 max-h-[78vh] overflow-y-auto space-y-8 text-[#0B1324] dark:text-slate-100">
          <header className="pb-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Sayan Gain</h1>
              <p className="text-base text-[#0071E3] dark:text-[#0A84FF] font-medium mt-1">
                Full-Stack Developer & Cloud Systems Architect
              </p>
            </div>
            <div className="text-sm text-slate-600 dark:text-slate-300 space-y-0.5 sm:text-right">
              <p>Platform: SAYAN NEXUS</p>
              <p>India · Remote Worldwide</p>
            </div>
          </header>

          <section>
            <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">
              Professional Experience
            </h3>
            <div className="space-y-5">
              {EXPERIENCE_TIMELINE.map((exp, idx) => (
                <div key={idx}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-semibold text-base">{exp.role}</h4>
                    <span className="text-xs font-num text-neutral-500 dark:text-neutral-400">
                      {exp.period}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                    {exp.organization}
                  </p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 leading-relaxed">
                    {exp.summary}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">
              Core Technical Capabilities
            </h3>
            <div className="grid sm:grid-cols-3 gap-5">
              {SKILLS_GROUPS.map((grp) => (
                <div key={grp.category}>
                  <h4 className="text-sm font-semibold mb-2">{grp.category}</h4>
                  <ul className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
                    {grp.items.map((item) => (
                      <li key={item.name}>{item.name}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">
              Selected Engineering Projects
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              {PORTFOLIO_PROJECTS.slice(0, 5).map((p) => (
                <div key={p.id} className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="font-semibold text-sm">{p.name}</h4>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{p.status}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {p.tagline}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="grid sm:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Education & Learning
              </h3>
              <div className="space-y-3">
                {EDUCATION_JOURNEY.map((ed, idx) => (
                  <div key={idx}>
                    <p className="font-semibold text-sm">{ed.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {ed.institution} · {ed.period}
                    </p>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Certifications & Focus
              </h3>
              <div className="space-y-3">
                {CERTIFICATIONS_LIST.map((c, idx) => (
                  <div key={idx}>
                    <p className="font-semibold text-sm">{c.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {c.issuer} · {c.year}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
