import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Sun,
  Moon,
  Menu,
  X,
  FileText,
  Github,
  Mail,
  Send,
  Globe,
  ExternalLink,
  CheckCircle2,
  BookOpen,
  Layers,
  RefreshCw,
  LogIn,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { fetchNexusApi, resolvePublicAssetUrl } from '../../lib/apiClient';
import { trackEvent } from '../../lib/analytics';
import { useNexus } from '../../context/NexusContext';
import { BrandLogo, ProfilePhotoFrame } from '../common/BrandLogo';
import { ProjectDetailModal } from './ProjectDetailModal';
import { ResumeModal } from './ResumeModal';
import {
  CERTIFICATIONS_LIST,
  EDUCATION_JOURNEY,
  EXPERIENCE_TIMELINE,
  I18N_COPY,
  PORTFOLIO_PROJECTS,
  ROADMAP_GOALS,
  SKILLS_GROUPS,
} from '../../data/portfolioData';
import { generateSafeDocId } from '../../utils/nexusLogic';
import type { PortfolioProject } from '../../types/nexus';

interface GitHubData {
  profile: {
    login: string;
    name: string | null;
    avatarUrl: string;
    bio: string | null;
    publicRepos: number;
    followers: number;
    following: number;
    htmlUrl: string;
  };
  repos: {
    id: number;
    name: string;
    description: string | null;
    language: string | null;
    stars: number;
    forks: number;
    updatedAt: string;
    htmlUrl: string;
  }[];
  events: {
    id: string;
    type: string;
    repo: string;
    createdAt: string;
  }[];
}

const TYPING_ROLES = [
  'Full-Stack Developer',
  'Firebase Security Architect',
  'Cloud Business Systems Builder',
  'Applied AI & Web Engineer',
];

interface PublicPortfolioProps {
  onOpenPortal: () => void;
}

export function PublicPortfolio({ onOpenPortal }: PublicPortfolioProps) {
  const { theme, toggleTheme, language, setLanguage, cmsProfile, publicBlogs, user, isAuthorized } = useNexus();
  const copy = I18N_COPY[language];

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<PortfolioProject | null>(null);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [activeSkillTab, setActiveSkillTab] = useState(0);
  const [projectFilter, setProjectFilter] = useState<string>('All');

  // Typing animation respecting prefers-reduced-motion
  const [roleIdx, setRoleIdx] = useState(0);
  const [typedText, setTypedText] = useState(TYPING_ROLES[0]);
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setTypedText(TYPING_ROLES[0]);
      return;
    }

    let charIdx = 0;
    let deleting = false;
    let currentRole = roleIdx;
    let timer: number;

    const step = () => {
      const target = TYPING_ROLES[currentRole];
      if (!deleting) {
        charIdx += 1;
        setTypedText(target.slice(0, charIdx));
        if (charIdx >= target.length) {
          deleting = true;
          timer = window.setTimeout(step, 1800);
          return;
        }
        timer = window.setTimeout(step, 55);
      } else {
        charIdx -= 1;
        setTypedText(target.slice(0, Math.max(0, charIdx)));
        if (charIdx <= 0) {
          deleting = false;
          currentRole = (currentRole + 1) % TYPING_ROLES.length;
          setRoleIdx(currentRole);
          timer = window.setTimeout(step, 300);
          return;
        }
        timer = window.setTimeout(step, 30);
      }
    };

    timer = window.setTimeout(step, 1400);
    return () => window.clearTimeout(timer);
  }, []);

  // Subtle mouse spotlight on hero (desktop non-reduced-motion only)
  const heroRef = useRef<HTMLElement | null>(null);
  const [pointerPos, setPointerPos] = useState({ x: 50, y: 35 });
  const handleHeroMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setPointerPos({ x, y });
  };

  // Real GitHub Activity fetcher (no fabricated numbers)
  const [ghUsername, setGhUsername] = useState<string>(cmsProfile?.githubUsername || '');
  const [ghData, setGhData] = useState<GitHubData | null>(null);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);

  const fetchGitHubActivity = async (usernameToFetch: string) => {
    const clean = usernameToFetch.trim();
    if (!clean) return;
    if (!/^[a-zA-Z0-9-]{1,39}$/.test(clean)) {
      setGhError('Invalid GitHub username format.');
      setGhData(null);
      return;
    }
    setGhLoading(true);
    setGhError(null);
    try {
      const apiResp = await fetchNexusApi<GitHubData>(`/api/github/${encodeURIComponent(clean)}`);
      if (apiResp.ok && apiResp.data) {
        setGhData(apiResp.data);
        return;
      }

      // On static GitHub Pages without VITE_API_BASE_URL, query GitHub's public REST API directly
      if (apiResp.backendUnavailable) {
        const ghHeaders = { Accept: 'application/vnd.github+json' };
        const [profileRes, reposRes, eventsRes] = await Promise.all([
          fetch(`https://api.github.com/users/${encodeURIComponent(clean)}`, { headers: ghHeaders }),
          fetch(`https://api.github.com/users/${encodeURIComponent(clean)}/repos?sort=updated&per_page=6`, {
            headers: ghHeaders,
          }),
          fetch(`https://api.github.com/users/${encodeURIComponent(clean)}/events/public?per_page=10`, {
            headers: ghHeaders,
          }),
        ]);
        if (!profileRes.ok) {
          setGhError(
            profileRes.status === 404
              ? `GitHub user "${clean}" was not found.`
              : `GitHub API returned status ${profileRes.status}.`
          );
          setGhData(null);
          return;
        }
        const profile = await profileRes.json();
        const repos = reposRes.ok ? await reposRes.json() : [];
        const events = eventsRes.ok ? await eventsRes.json() : [];
        setGhData({
          profile: {
            login: profile.login,
            name: profile.name,
            avatarUrl: profile.avatar_url,
            bio: profile.bio,
            publicRepos: profile.public_repos ?? 0,
            followers: profile.followers ?? 0,
            following: profile.following ?? 0,
            htmlUrl: profile.html_url,
          },
          repos: Array.isArray(repos)
            ? repos.map((r: Record<string, unknown>) => ({
                id: Number(r.id) || 0,
                name: String(r.name || ''),
                description: r.description ? String(r.description) : null,
                language: r.language ? String(r.language) : null,
                stars: Number(r.stargazers_count) || 0,
                forks: Number(r.forks_count) || 0,
                updatedAt: String(r.updated_at || ''),
                htmlUrl: String(r.html_url || ''),
              }))
            : [],
          events: Array.isArray(events)
            ? events.map((ev: Record<string, unknown>) => ({
                id: String(ev.id || ''),
                type: String(ev.type || ''),
                repo: String((ev.repo as Record<string, unknown> | undefined)?.name ?? ''),
                createdAt: String(ev.created_at || ''),
              }))
            : [],
        });
        return;
      }

      setGhError(apiResp.error || 'Unable to load GitHub profile.');
      setGhData(null);
    } catch {
      setGhError('Network error while connecting to GitHub API.');
      setGhData(null);
    } finally {
      setGhLoading(false);
    }
  };

  useEffect(() => {
    if (cmsProfile?.githubUsername) {
      setGhUsername(cmsProfile.githubUsername);
      fetchGitHubActivity(cmsProfile.githubUsername);
    }
  }, [cmsProfile?.githubUsername]);

  // Contact Form with honeypot spam guard -> Firestore contactMessages
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [contactHoney, setContactHoney] = useState('');
  const [contactState, setContactState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [contactError, setContactError] = useState('');

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactHoney.trim()) {
      setContactState('sent');
      return;
    }
    if (!contactName.trim() || !contactEmail.includes('@') || !contactSubject.trim() || contactMsg.trim().length < 5) {
      setContactError('Please fill in your name, a valid email, subject, and message (at least 5 characters).');
      setContactState('error');
      return;
    }
    setContactState('sending');
    setContactError('');
    try {
      const msgId = generateSafeDocId('msg');
      await setDoc(doc(db, 'contactMessages', msgId), {
        name: contactName.trim().slice(0, 120),
        email: contactEmail.trim().slice(0, 200),
        subject: contactSubject.trim().slice(0, 180),
        message: contactMsg.trim().slice(0, 2500),
        status: 'unread',
        createdAt: serverTimestamp(),
      });
      setContactState('sent');
      trackEvent('contact_form_submit');
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMsg('');
    } catch {
      setContactError('Could not deliver your message right now. Please try again.');
      setContactState('error');
    }
  };

  // Newsletter subscription -> Firestore newsletterSubscribers
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) {
      setNewsletterStatus('error');
      return;
    }
    setNewsletterStatus('saving');
    try {
      const subId = generateSafeDocId('sub');
      await setDoc(doc(db, 'newsletterSubscribers', subId), {
        email: newsletterEmail.trim().slice(0, 200),
        createdAt: serverTimestamp(),
      });
      setNewsletterStatus('saved');
      trackEvent('newsletter_subscribe');
      setNewsletterEmail('');
    } catch {
      setNewsletterStatus('error');
    }
  };

  const categories = ['All', 'Real-Time Systems', 'Artificial Intelligence', 'FinTech & Accounting', 'Full-Stack Platform'];
  const filteredProjects =
    projectFilter === 'All'
      ? PORTFOLIO_PROJECTS
      : PORTFOLIO_PROJECTS.filter((p) => p.category === projectFilter);

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#090D16] text-neutral-900 dark:text-neutral-100 transition-colors">
      {/* 3-Zone Top Bar Contract (strictly Brand — 5 single-line links — 1 primary CTA) */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#090D16]/90 backdrop-blur-md border-b border-black/[0.06] dark:border-white/[0.08] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#home" aria-label="SAYAN NEXUS Home" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] rounded-lg">
            <BrandLogo />
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#about" className="hover:text-[#0B1324] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#projects" className="hover:text-[#0B1324] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Projects
            </a>
            <a href="#experience" className="hover:text-[#0B1324] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Experience
            </a>
            <a href="#blog" className="hover:text-[#0B1324] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Articles
            </a>
            <a href="#contact" className="hover:text-[#0B1324] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPortal}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-[#0071E3] dark:bg-[#0A84FF] text-white text-xs sm:text-sm font-medium hover:bg-[#005BB5] dark:hover:bg-[#3B9BFF] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>{user && isAuthorized ? 'Open Portal' : copy.openPortal}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-xl text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#111827] px-4 py-3 flex flex-col gap-1"
          >
            {[
              ['#about', 'About'],
              ['#skills', 'Skills'],
              ['#projects', 'Projects'],
              ['#experience', 'Experience'],
              ['#github', 'GitHub'],
              ['#blog', 'Articles'],
              ['#contact', 'Contact'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenPortal();
              }}
              className="mt-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium"
            >
              <LogIn className="w-4 h-4" />
              <span>{user && isAuthorized ? 'Open Portal' : copy.openPortal}</span>
            </button>
          </nav>
        )}
      </header>

      <main>
        {/* 1. HOME / INTERACTIVE DEVELOPER DASHBOARD HERO */}
        <section
          id="home"
          ref={heroRef}
          onMouseMove={handleHeroMove}
          className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80"
          style={{
            backgroundImage:
              theme === 'dark'
                ? `radial-gradient(600px circle at ${pointerPos.x}% ${pointerPos.y}%, rgba(10, 132, 255, 0.10), transparent 65%)`
                : `radial-gradient(600px circle at ${pointerPos.x}% ${pointerPos.y}%, rgba(0, 113, 227, 0.06), transparent 65%)`,
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-16 lg:pt-16 lg:pb-20">
            {/* Utility Toolbar inside Hero (Theme & Bilingual Switch) */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-8">
              <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                {copy.heroKicker}
              </p>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/90">
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === 'en'
                        ? 'bg-white dark:bg-[#0D1528] text-[#0B1324] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('bn')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === 'bn'
                        ? 'bg-white dark:bg-[#0D1528] text-[#0B1324] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>
              </div>
            </div>

            {/* Split-Screen Hero */}
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="text-sm font-mono text-[#0071E3] dark:text-[#0A84FF] mb-3 min-h-[20px]">
                  {typedText}
                  <span className="inline-block w-0.5 h-4 bg-[#0071E3] dark:bg-[#0A84FF] ml-1 align-middle" aria-hidden="true" />
                </p>
                <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-tight leading-[1.1] text-[#0B1324] dark:text-white">
                  {cmsProfile?.heroTitle || copy.heroTitle}
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {cmsProfile?.heroSubtitle || copy.heroSubtitle}
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href="#projects"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0B1324] dark:bg-white text-white dark:text-[#0B1324] text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <span>{copy.exploreProjects}</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setResumeOpen(true);
                      trackEvent('resume_preview_open');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#0B1324] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Resume / CV</span>
                  </button>
                  <a
                    href="#contact"
                    className="px-4 py-3 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors whitespace-nowrap"
                  >
                    {copy.contactMe}
                  </a>
                </div>
              </div>

              {/* Right Column: Prominent Real Circular Profile Frame */}
              <div className="lg:col-span-5 flex">
                <div className="w-full rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 p-8 flex flex-col items-center justify-center text-center">
                  <ProfilePhotoFrame photoUrl={cmsProfile?.profilePhotoUrl} size="lg" />
                  <h2 className="mt-6 text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                    Sayan Gain
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Full-Stack Developer · Founder, SAYAN NEXUS
                  </p>
                  {!cmsProfile?.profilePhotoUrl && (
                    <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
                      Add your real photograph at <code className="font-mono">assets/images/profile-photo.jpg</code> or upload directly from the Super Admin CMS portal.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Full-Width 4-Column Live Platform Strip (100% Real Data) */}
            <div className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Featured Portfolio Systems</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1324] dark:text-white">
                  {PORTFOLIO_PROJECTS.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Published Articles (Live DB)</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1324] dark:text-white">
                  {publicBlogs.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">GitHub Public Repos</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0B1324] dark:text-white">
                  {ghData ? ghData.profile.publicRepos : 'Connect Below'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Private Management Portal</p>
                <p className="mt-1 text-base font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                  Firebase Zero-Trust RBAC
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ABOUT ME */}
        <section id="about" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-4 flex justify-center lg:justify-start">
              <ProfilePhotoFrame photoUrl={cmsProfile?.profilePhotoUrl} size="md" showUploadHint={false} />
            </div>
            <div className="lg:col-span-8 space-y-4">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">About Me</p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                {copy.aboutHeading}
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                {language === 'bn'
                  ? cmsProfile?.aboutBioBn || copy.aboutBody
                  : cmsProfile?.aboutBioEn || copy.aboutBody}
              </p>
              <div className="pt-4 grid sm:grid-cols-3 gap-6 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-[#0B1324] dark:text-white">Architecture First</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Normalized databases, hardened security rules, and modular ES TypeScript codebases.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0B1324] dark:text-white">Mobile Performance</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Touch-friendly controls, compositor-only animations, and lean bundles for everyday phones.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0B1324] dark:text-white">Honest Engineering</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Real cloud integrations, verified authentication, and transparent live metrics.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. FEATURED PROJECTS (Netflix-Inspired Interactive Showcase) */}
        <section id="projects" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#080F20]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Featured Work</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                  Selected Projects & Products
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProjectFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      projectFilter === cat
                        ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1324] dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProjects.map((project) => (
                <article
                  key={project.id}
                  className="group rounded-2xl bg-[#F8FAFC] dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-1"
                >
                  <div className="aspect-video w-full bg-[#060B18] overflow-hidden relative">
                    {project.image ? (
                      <img
                        src={project.image}
                        alt={project.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0B1324] via-[#132548] to-[#060B18] p-6 text-center">
                        <Layers className="w-8 h-8 text-[#0A84FF] mb-2" />
                        <span className="text-xs font-mono text-slate-300">R&amp;D Incubator Track</span>
                      </div>
                    )}
                  </div>

                  <div className="p-6 flex-1 flex flex-col">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {project.category} · {project.status}
                    </p>
                    <h3 className="mt-1.5 text-xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                      {project.name}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                      {project.tagline}
                    </p>
                    <p className="mt-4 text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {project.technologies.slice(0, 4).join(' · ')}
                    </p>
                    <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProject(project);
                          trackEvent('project_case_study_open', {
                            project_id: project.id,
                            project_name: project.name,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0071E3] dark:text-[#0A84FF] hover:underline whitespace-nowrap"
                      >
                        <span>View Case Study</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${project.name} on GitHub`}
                        className="p-2 rounded-lg text-slate-500 hover:text-[#0B1324] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Github className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. SKILLS & TECHNOLOGIES */}
        <section id="skills" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Technical Stack</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                  Skills &amp; Engineering Depth
                </h2>
              </div>
              <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-200/60 dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
                {SKILLS_GROUPS.map((group, idx) => (
                  <button
                    key={group.category}
                    type="button"
                    onClick={() => setActiveSkillTab(idx)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      activeSkillTab === idx
                        ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {group.category}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {SKILLS_GROUPS[activeSkillTab].items.map((skill) => (
                <div
                  key={skill.name}
                  className="p-5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between gap-4 mb-2.5">
                    <span className="text-sm font-medium text-[#0B1324] dark:text-white">
                      {skill.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {skill.level}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0071E3] dark:bg-[#0A84FF] transition-all duration-500"
                      style={{ width: `${skill.level}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. EXPERIENCE, EDUCATION, CERTIFICATIONS & ROADMAP */}
        <section id="experience" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#080F20]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
            <div className="grid lg:grid-cols-12 gap-10">
              <div className="lg:col-span-4">
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Experience</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                  Engineering Journey
                </h2>
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Delivering full-stack web software, cloud infrastructure, and private business automation platforms.
                </p>
              </div>
              <div className="lg:col-span-8 space-y-8">
                {EXPERIENCE_TIMELINE.map((exp, idx) => (
                  <div key={idx} className="pb-8 border-b border-slate-200 dark:border-slate-800 last:border-none last:pb-0">
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{exp.period}</p>
                    <h3 className="mt-1 text-xl font-bold text-[#0B1324] dark:text-white">{exp.role}</h3>
                    <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mt-0.5">{exp.organization}</p>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{exp.summary}</p>
                    <ul className="mt-4 space-y-2">
                      {exp.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm text-slate-600 dark:text-slate-300">
                          <CheckCircle2 className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div id="education" className="grid lg:grid-cols-2 gap-10 pt-12 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Education &amp; Learning</p>
                <h3 className="mt-2 text-2xl font-bold text-[#0B1324] dark:text-white">Academic &amp; Technical Foundation</h3>
                <div className="mt-6 space-y-6">
                  {EDUCATION_JOURNEY.map((item, idx) => (
                    <div key={idx} className="pb-5 border-b border-slate-200 dark:border-slate-800 last:border-none">
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{item.period}</p>
                      <h4 className="mt-1 text-base font-semibold text-[#0B1324] dark:text-white">{item.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.institution}</p>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Achievements &amp; Certifications</p>
                <h3 className="mt-2 text-2xl font-bold text-[#0B1324] dark:text-white">Specializations &amp; Credentials</h3>
                <div className="mt-6 space-y-6">
                  {CERTIFICATIONS_LIST.map((cert, idx) => (
                    <div key={idx} className="pb-5 border-b border-slate-200 dark:border-slate-800 last:border-none">
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {cert.issuer} · {cert.year}
                      </p>
                      <h4 className="mt-1 text-base font-semibold text-[#0B1324] dark:text-white">{cert.title}</h4>
                      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{cert.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Goals & Roadmap */}
            <div id="roadmap" className="pt-12 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Vision &amp; Roadmap</p>
              <h3 className="mt-2 text-2xl font-bold text-[#0B1324] dark:text-white">Engineering Goals</h3>
              <div className="mt-6 grid md:grid-cols-3 gap-6">
                {ROADMAP_GOALS.map((goal) => (
                  <div
                    key={goal.phase}
                    className="p-6 rounded-xl bg-[#F8FAFC] dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800"
                  >
                    <p className="text-xs font-mono text-[#0071E3] dark:text-[#0A84FF]">{goal.phase}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{goal.horizon}</p>
                    <h4 className="mt-3 text-base font-bold text-[#0B1324] dark:text-white">{goal.title}</h4>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {goal.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. LIVE GITHUB ACTIVITY (100% Real API — Zero Fake Stats) */}
        <section id="github" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Open Source &amp; Activity</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                  Live GitHub Activity
                </h2>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  fetchGitHubActivity(ghUsername);
                }}
                className="flex items-center gap-2 w-full md:w-auto"
              >
                <label htmlFor="github-username-input" className="sr-only">
                  GitHub username
                </label>
                <input
                  id="github-username-input"
                  type="text"
                  value={ghUsername}
                  onChange={(e) => setGhUsername(e.target.value)}
                  placeholder="Enter GitHub username (e.g. sayan-gain)"
                  className="flex-1 md:w-64 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-sm text-[#0B1324] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
                <button
                  type="submit"
                  disabled={ghLoading || !ghUsername.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1324] dark:bg-[#0A84FF] text-white text-sm font-medium disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${ghLoading ? 'animate-spin' : ''}`} />
                  <span>Load Live</span>
                </button>
              </form>
            </div>

            {ghError && (
              <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
                {ghError}
              </div>
            )}

            {!ghData && !ghError && (
              <div className="p-8 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
                <Github className="w-8 h-8 mx-auto text-slate-400 mb-3" />
                <h3 className="text-base font-semibold text-[#0B1324] dark:text-white">
                  Connect Your Real GitHub Profile
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                  SAYAN NEXUS never fabricates commit counts or repositories. Enter a GitHub username above — or set your default username in the Admin CMS — to display live repositories and public activity.
                </p>
              </div>
            )}

            {ghData && (
              <div className="space-y-6">
                <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <img
                      src={ghData.profile.avatarUrl}
                      alt={ghData.profile.login}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full border border-slate-200 dark:border-slate-700"
                    />
                    <div>
                      <h3 className="text-lg font-bold text-[#0B1324] dark:text-white">
                        {ghData.profile.name || ghData.profile.login}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        @{ghData.profile.login} · {ghData.profile.publicRepos} Public Repos · {ghData.profile.followers} Followers
                      </p>
                    </div>
                  </div>
                  <a
                    href={ghData.profile.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
                  >
                    <span>Open GitHub Profile</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {ghData.repos.map((repo) => (
                    <a
                      key={repo.id}
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 hover:border-[#0071E3] dark:hover:border-[#0A84FF] transition-colors flex flex-col justify-between"
                    >
                      <div>
                        <h4 className="font-semibold text-base text-[#0B1324] dark:text-white truncate">
                          {repo.name}
                        </h4>
                        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {repo.description || 'No description provided.'}
                        </p>
                      </div>
                      <p className="mt-4 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {repo.language || 'Code'} · ★ {repo.stars} · Forks {repo.forks}
                      </p>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 7. BLOG & ARTICLES (Live Firestore CMS) + NEWSLETTER */}
        <section id="blog" className="py-20 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#080F20]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Engineering Notes</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                  Articles &amp; Publications
                </h2>
              </div>

              <form onSubmit={handleNewsletter} className="flex items-center gap-2 w-full md:w-auto">
                <label htmlFor="newsletter-email" className="sr-only">
                  Email for newsletter
                </label>
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Subscribe with email..."
                  className="flex-1 md:w-64 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0D1528] text-sm"
                />
                <button
                  type="submit"
                  disabled={newsletterStatus === 'saving'}
                  className="px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] whitespace-nowrap"
                >
                  {newsletterStatus === 'saved' ? 'Subscribed' : 'Subscribe'}
                </button>
              </form>
            </div>

            {publicBlogs.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F8FAFC] dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
                <BookOpen className="w-8 h-8 mx-auto text-slate-400 mb-3" />
                <h3 className="text-base font-semibold text-[#0B1324] dark:text-white">
                  No Published Articles Yet
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Articles authored and published inside the SAYAN NEXUS CMS appear here automatically with sanitized HTML and SEO slugs.
                </p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {publicBlogs.map((post) => (
                  <article
                    key={post.id}
                    className="p-6 rounded-2xl bg-[#F8FAFC] dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 flex flex-col"
                  >
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {post.language.toUpperCase()} · /{post.slug}
                    </p>
                    <h3 className="mt-2 text-lg font-bold text-[#0B1324] dark:text-white">{post.title}</h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                      {post.excerpt || DOMPurify.sanitize(post.content, { ALLOWED_TAGS: [] }).slice(0, 160)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 8. CONTACT ME */}
        <section id="contact" className="py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Get In Touch</p>
              <h2 className="text-3xl font-bold tracking-tight text-[#0B1324] dark:text-white">
                Start a Conversation
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Have a full-stack architecture project, web platform build, or technical collaboration in mind? Send a message directly into Sayan&apos;s workspace inbox.
              </p>
              <div className="pt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                  <span>Direct encrypted inbox via SAYAN NEXUS</span>
                </p>
                <p className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                  <span>Available for remote engineering engagements worldwide</span>
                </p>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="lg:col-span-7 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-5"
            >
              {/* Invisible honeypot field for spam protection */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={contactHoney}
                  onChange={(e) => setContactHoney(e.target.value)}
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Your Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    maxLength={120}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    maxLength={200}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="alex@company.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  required
                  maxLength={180}
                  value={contactSubject}
                  onChange={(e) => setContactSubject(e.target.value)}
                  placeholder="Project architecture inquiry"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  maxLength={2500}
                  value={contactMsg}
                  onChange={(e) => setContactMsg(e.target.value)}
                  placeholder="Tell me about your goals, timeline, and stack..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
              </div>

              {contactState === 'error' && (
                <p className="text-sm text-red-600 dark:text-red-400" role="alert">
                  {contactError}
                </p>
              )}
              {contactState === 'sent' && (
                <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">
                  Message delivered cleanly to Sayan Gain&apos;s inbox.
                </p>
              )}

              <button
                type="submit"
                disabled={contactState === 'sending'}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] disabled:opacity-50 transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{contactState === 'sending' ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Clean Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-10 bg-white dark:bg-[#060B18] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <BrandLogo compact />
            <span>© {new Date().getFullYear()} Sayan Gain · SAYAN NEXUS</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href={resolvePublicAssetUrl('sitemap.xml')}
              className="hover:text-[#0B1324] dark:hover:text-white transition-colors"
            >
              Sitemap
            </a>
            <a
              href={resolvePublicAssetUrl('robots.txt')}
              className="hover:text-[#0B1324] dark:hover:text-white transition-colors"
            >
              Robots
            </a>
            <button
              type="button"
              onClick={() => setResumeOpen(true)}
              className="hover:text-[#0B1324] dark:hover:text-white transition-colors"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onOpenPortal}
              className="font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
            >
              Private Portal
            </button>
          </div>
        </div>
      </footer>

      <ProjectDetailModal project={selectedProject} onClose={() => setSelectedProject(null)} />
      <ResumeModal open={resumeOpen} onClose={() => setResumeOpen(false)} />
    </div>
  );
}
