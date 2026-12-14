import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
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
import { generateSafeDocId, sanitizeExternalUrl } from '../../utils/nexusLogic';
import type { PortfolioProject } from '../../types/nexus';

import heroArchitectureImg from '../../assets/images/hero_studio_architecture_1797135506522.jpg';
import heroCraftImg from '../../assets/images/hero_systems_craft_1797135506006.jpg';
import heroWorkspaceImg from '../../assets/images/hero_minimal_workspace_1797135509862.jpg';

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

interface HeroChapter {
  id: string;
  labelEn: string;
  labelBn: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  captionEn: string;
  captionBn: string;
  visual: string;
  useRealPortraitIfAvailable?: boolean;
}

const HERO_CHAPTERS: HeroChapter[] = [
  {
    id: 'overview',
    labelEn: 'Overview',
    labelBn: 'পরিচিতি',
    titleEn: 'Building refined web platforms and cloud business systems.',
    titleBn: 'আধুনিক ওয়েব প্ল্যাটফর্ম এবং সুরক্ষিত ক্লাউড বিজনেস সিস্টেম নির্মাণ।',
    bodyEn:
      'I am Sayan Gain — a full-stack developer designing calm, dependable web applications, Firebase architectures, and business software under SAYAN NEXUS.',
    bodyBn:
      'আমি সায়ন গাইন — একজন ফুল-স্ট্যাক ডেভেলপার। SAYAN NEXUS-এর অধীনে আমি আধুনিক ইন্টারফেস, সুরক্ষিত Firebase আর্কিটেকচার এবং কার্যকরী সফটওয়্যার তৈরি করি।',
    captionEn: 'Sayan Gain · Independent Studio',
    captionBn: 'সায়ন গাইন · ইন্ডিপেন্ডেন্ট স্টুডিও',
    visual: heroArchitectureImg,
    useRealPortraitIfAvailable: true,
  },
  {
    id: 'systems',
    labelEn: 'Systems',
    labelBn: 'সিস্টেম',
    titleEn: 'Cloud architecture engineered for clarity and speed.',
    titleBn: 'স্বচ্ছতা ও গতির জন্য নির্মিত নির্ভরযোগ্য ক্লাউড আর্কিটেকচার।',
    bodyEn:
      'From real-time communication suites and double-entry retail accounting to server-secured AI workflows, every layer is built to stay fast and maintainable.',
    bodyBn:
      'রিয়েল-টাইম মেসেজিং, ডাবল-এন্ট্রি অ্যাকাউন্টিং এবং সার্ভার-সিকিউরড এআই ওয়ার্কফ্লো—প্রতিটি সিস্টেম দ্রুত এবং সহজলভ্যভাবে তৈরি।',
    captionEn: 'Systems & Infrastructure',
    captionBn: 'সিস্টেম ও ইনফ্রাস্ট্রাকচার',
    visual: heroCraftImg,
  },
  {
    id: 'craft',
    labelEn: 'Craft',
    labelBn: 'ডিজাইন',
    titleEn: 'Quiet minimalism that feels effortless on every screen.',
    titleBn: 'প্রতিটি স্ক্রিনে সাবলীল ও পরিচ্ছন্ন মিনিমাল ডিজাইন।',
    bodyEn:
      'Clean typography, generous breathing room, and tactile motion crafted to perform seamlessly across desktop workstations and everyday mobile phones.',
    bodyBn:
      'সুন্দর টাইপোগ্রাফি, পরিমিত স্পেস এবং স্মুথ অ্যানিমেশন—যা ডেস্কটপ এবং মোবাইল উভয় ডিভাইসেই দারুণ অভিজ্ঞতা দেয়।',
    captionEn: 'Interface & Motion Craft',
    captionBn: 'ইন্টারফেস ও মোশন ক্রাফট',
    visual: heroWorkspaceImg,
  },
  {
    id: 'security',
    labelEn: 'Security',
    labelBn: 'নিরাপত্তা',
    titleEn: 'Zero-trust discipline from database rules to user interface.',
    titleBn: 'ডেটাবেস রুলস থেকে ইন্টারফেস পর্যন্ত সম্পূর্ণ নিরাপত্তা।',
    bodyEn:
      'Role-based access control, verified backend tokens, sanitized inputs, and encrypted backups protect real client workflows without slowing teams down.',
    bodyBn:
      'রোল-বেসড অ্যাক্সেস কন্ট্রোল, ভেরিফায়েড টোকেন এবং এনক্রিপ্টেড ব্যাকআপ আপনার বিজনেস ডেটাকে সবসময় সুরক্ষিত রাখে।',
    captionEn: 'Zero-Trust Cloud Security',
    captionBn: 'জিরো-ট্রাস্ট ক্লাউড সিকিউরিটি',
    visual: heroArchitectureImg,
  },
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
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);

  // True 120Hz scroll-progress hairline driven by direct ref transform inside rAF (ZERO React re-renders on scroll)
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const next = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scale3d(${next}, 1, 1)`;
      }
      rafId = 0;
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };
    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Check whether Sayan's real profile photo is available for the hero stage
  const customPhotoSrc =
    sanitizeExternalUrl(cmsProfile?.profilePhotoUrl) || resolvePublicAssetUrl('assets/images/profile-photo.jpg');
  const [realPortraitReady, setRealPortraitReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    if (!customPhotoSrc) {
      setRealPortraitReady(false);
      return;
    }
    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      if (mounted) setRealPortraitReady(true);
    };
    probe.onerror = () => {
      if (mounted) setRealPortraitReady(false);
    };
    probe.src = customPhotoSrc;
    return () => {
      mounted = false;
    };
  }, [customPhotoSrc]);

  // True 120Hz compositor-only pointer parallax via direct ref transform (ZERO React re-renders)
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageImgRef = useRef<HTMLImageElement | null>(null);
  const stageRafRef = useRef<number>(0);
  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current || !stageImgRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * -12;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * -12;
    if (stageRafRef.current) window.cancelAnimationFrame(stageRafRef.current);
    stageRafRef.current = window.requestAnimationFrame(() => {
      if (stageImgRef.current) {
        stageImgRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      stageRafRef.current = 0;
    });
  };
  const handleStageMouseLeave = () => {
    if (stageRafRef.current) {
      window.cancelAnimationFrame(stageRafRef.current);
      stageRafRef.current = 0;
    }
    if (stageImgRef.current) {
      stageImgRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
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

  const activeChapter = HERO_CHAPTERS[activeChapterIdx] || HERO_CHAPTERS[0];
  const heroHeadline =
    activeChapterIdx === 0 && language === 'en' && cmsProfile?.heroTitle
      ? cmsProfile.heroTitle
      : language === 'bn'
        ? activeChapter.titleBn
        : activeChapter.titleEn;
  const heroLead =
    activeChapterIdx === 0 && language === 'en' && cmsProfile?.heroSubtitle
      ? cmsProfile.heroSubtitle
      : language === 'bn'
        ? activeChapter.bodyBn
        : activeChapter.bodyEn;
  const activeStageImage =
    activeChapter.useRealPortraitIfAvailable && realPortraitReady && customPhotoSrc
      ? customPhotoSrc
      : activeChapter.visual;

  return (
    <div className="min-h-screen bg-[#F6F5F2] dark:bg-[#090B0F] text-[#111318] dark:text-[#F4F5F7] transition-colors">
      {/* 120Hz zero-rerender scroll progress hairline */}
      <div
        ref={progressBarRef}
        aria-hidden="true"
        style={{ transform: 'scale3d(0, 1, 1)' }}
        className="fixed top-0 left-0 right-0 h-[2px] z-50 origin-left bg-[#0071E3] dark:bg-[#0A84FF] will-change-transform no-print pointer-events-none"
      />

      {/* 3-Zone Top Bar Contract (Brand — 5 single-line links — 1 primary CTA, solid surface for glitch-free 120Hz scrolling) */}
      <header className="sticky top-0 z-40 bg-[#F6F5F2] dark:bg-[#090B0F] border-b border-[#E5E3DD] dark:border-[#1B202C] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#home"
            aria-label="SAYAN NEXUS Home"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] rounded-lg"
          >
            <BrandLogo />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-neutral-600 dark:text-neutral-300"
          >
            <a href="#about" className="hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#projects" className="hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Projects
            </a>
            <a href="#experience" className="hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Experience
            </a>
            <a href="#blog" className="hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Articles
            </a>
            <a href="#contact" className="hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPortal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-xs sm:text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] focus-visible:ring-offset-2"
            >
              <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>{user && isAuthorized ? 'Open Portal' : copy.openPortal}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#11141C] px-4 py-3 flex flex-col gap-1"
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
                className="px-3 py-2.5 rounded-lg text-sm font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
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
              className="mt-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-sm font-medium"
            >
              <LogIn className="w-4 h-4" />
              <span>{user && isAuthorized ? 'Open Portal' : copy.openPortal}</span>
            </button>
          </nav>
        )}
      </header>

      <main>
        {/* 1. EDITORIAL ANIMATED SPLIT-SCREEN HERO */}
        <section
          id="home"
          className="relative overflow-hidden border-b border-black/[0.07] dark:border-white/[0.08]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16 lg:pt-12 lg:pb-24">
            {/* Clean Utility Bar inside Hero (Static Role Label + Chapter Selector + Language/Theme Controls) */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-8 lg:pb-12">
              <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                Sayan Gain · {copy.heroKicker}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <div
                  role="tablist"
                  aria-label="Hero showcase chapters"
                  className="inline-flex items-center p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]"
                >
                  {HERO_CHAPTERS.map((chapter, idx) => {
                    const active = activeChapterIdx === idx;
                    return (
                      <button
                        key={chapter.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveChapterIdx(idx)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#111318] dark:bg-white text-white dark:text-[#111318]'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                        }`}
                      >
                        {language === 'bn' ? chapter.labelBn : chapter.labelEn}
                      </button>
                    );
                  })}
                </div>

                <div className="inline-flex items-center p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === 'en'
                        ? 'bg-white dark:bg-[#191E29] text-[#111318] dark:text-white shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('bn')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      language === 'bn'
                        ? 'bg-white dark:bg-[#191E29] text-[#111318] dark:text-white shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.12] bg-white/80 dark:bg-[#131722] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-[#1A202E] transition-colors whitespace-nowrap"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>
              </div>
            </div>

            {/* Split-Screen Editorial Canvas */}
            <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between py-2">
                <div>
                  <div key={`${activeChapter.id}-${language}`} className="animate-editorial-reveal">
                    <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] font-medium tracking-[-0.03em] leading-[1.06] text-[#111318] dark:text-white max-w-2xl">
                      {heroHeadline}
                    </h1>
                    <p className="mt-6 text-base sm:text-[17px] text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-xl">
                      {heroLead}
                    </p>
                  </div>

                  <div className="mt-9 flex flex-wrap items-center gap-3.5">
                    <a
                      href="#projects"
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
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
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-black/[0.14] dark:border-white/[0.16] text-sm font-medium text-[#111318] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Resume / CV</span>
                    </button>
                    <a
                      href="#contact"
                      className="px-3 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-300 hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors whitespace-nowrap"
                    >
                      {copy.contactMe}
                    </a>
                  </div>
                </div>

                {/* Clean Editorial Numeric Strip (Normal modern Outfit numbers — zero monospace) */}
                <div className="mt-14 pt-8 border-t border-black/[0.08] dark:border-white/[0.09] grid grid-cols-2 sm:grid-cols-4 gap-6">
                  <div>
                    <p className="text-3xl sm:text-4xl font-medium tracking-tight font-num text-[#111318] dark:text-white">
                      {PORTFOLIO_PROJECTS.length}
                    </p>
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Featured Systems
                    </p>
                  </div>
                  <div>
                    <p className="text-3xl sm:text-4xl font-medium tracking-tight font-num text-[#111318] dark:text-white">
                      {publicBlogs.length}
                    </p>
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Published Articles
                    </p>
                  </div>
                  <div>
                    <p className="text-3xl sm:text-4xl font-medium tracking-tight font-num text-[#111318] dark:text-white">
                      {ghData ? ghData.profile.publicRepos : '—'}
                    </p>
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      GitHub Public Repos
                    </p>
                  </div>
                  <div>
                    <p className="text-3xl sm:text-4xl font-medium tracking-tight font-num text-[#111318] dark:text-white">
                      4+
                    </p>
                    <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      Years Engineering
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Full-Height Animated Studio Showcase Stage */}
              <div
                ref={stageRef}
                onMouseMove={handleStageMouseMove}
                onMouseLeave={handleStageMouseLeave}
                className="lg:col-span-5 flex"
              >
                <div className="relative w-full min-h-[400px] sm:min-h-[480px] lg:min-h-[540px] rounded-2xl overflow-hidden bg-[#EAE7E1] dark:bg-[#131722] border border-black/[0.07] dark:border-white/[0.08]">
                  <div
                    key={activeStageImage}
                    className="absolute -inset-3 animate-stage-reveal"
                  >
                    <img
                      ref={stageImgRef}
                      src={activeStageImage}
                      alt={language === 'bn' ? activeChapter.captionBn : activeChapter.captionEn}
                      referrerPolicy="no-referrer"
                      style={{ transform: 'translate3d(0, 0, 0)' }}
                      className={`w-full h-full object-cover transition-transform duration-200 ease-out will-change-transform ${
                        activeChapter.useRealPortraitIfAvailable && realPortraitReady
                          ? 'object-[22%_top]'
                          : 'object-center'
                      }`}
                    />
                  </div>

                  {/* Measured Contrast Scrim for Studio Caption */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />

                  <div className="absolute bottom-0 inset-x-0 p-6 sm:p-7 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-white/75">
                        {language === 'bn' ? activeChapter.captionBn : activeChapter.captionEn}
                      </p>
                      <p className="mt-1 text-xl font-medium tracking-tight text-white" style={{ fontFamily: 'var(--font-display)' }}>
                        Sayan Gain
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {HERO_CHAPTERS.map((ch, idx) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setActiveChapterIdx(idx)}
                          aria-label={`View ${ch.labelEn}`}
                          className={`h-1.5 rounded-full transition-all duration-300 ${
                            activeChapterIdx === idx
                              ? 'w-6 bg-white'
                              : 'w-1.5 bg-white/40 hover:bg-white/70'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ABOUT ME */}
        <section id="about" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-4 flex flex-col items-center lg:items-start">
              <ProfilePhotoFrame photoUrl={cmsProfile?.profilePhotoUrl} size="md" showUploadHint={false} />
              <div className="mt-5 text-center lg:text-left">
                <p className="text-lg font-medium text-[#111318] dark:text-white" style={{ fontFamily: 'var(--font-display)' }}>
                  Sayan Gain
                </p>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Founder · SAYAN NEXUS
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-5">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">About Me</p>
              <h2 className="text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
                {copy.aboutHeading}
              </h2>
              <p className="text-base text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-3xl">
                {language === 'bn'
                  ? cmsProfile?.aboutBioBn || copy.aboutBody
                  : cmsProfile?.aboutBioEn || copy.aboutBody}
              </p>
              <div className="pt-6 grid sm:grid-cols-3 gap-6 border-t border-black/[0.08] dark:border-white/[0.08]">
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-white">Architecture First</p>
                  <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    Normalized databases, hardened security rules, and modular TypeScript codebases.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-white">Mobile Performance</p>
                  <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    Touch-friendly controls, smooth compositor motion, and lean bundles for everyday phones.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-white">Honest Engineering</p>
                  <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    Real cloud integrations, verified authentication, and transparent live data.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. FEATURED PROJECTS (Curated Editorial Bento Showcase) */}
        <section id="projects" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#0D1017]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Selected Work</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
                  Projects &amp; Products
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F4F3EF] dark:bg-[#141822] border border-black/[0.06] dark:border-white/[0.08]">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setProjectFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      projectFilter === cat
                        ? 'bg-[#111318] dark:bg-white text-white dark:text-[#111318]'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProjects.map((project, index) => {
                const isLeadFeature = projectFilter === 'All' && index === 0;
                return (
                  <article
                    key={project.id}
                    className={`group rounded-2xl bg-[#F6F5F2] dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] overflow-hidden flex flex-col transition-transform duration-300 hover:-translate-y-1 ${
                      isLeadFeature ? 'lg:col-span-2' : ''
                    }`}
                  >
                    <div
                      className={`${
                        isLeadFeature ? 'aspect-[16/9] lg:aspect-[21/10]' : 'aspect-[16/10]'
                      } w-full bg-[#111318] overflow-hidden relative`}
                    >
                      {project.image ? (
                        <img
                          src={project.image}
                          alt={project.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#141923] via-[#1C2434] to-[#0E1118] p-6 text-center">
                          <Layers className="w-8 h-8 text-[#0A84FF] mb-2" />
                          <span className="text-xs font-medium text-neutral-300">Upcoming Research Track</span>
                        </div>
                      )}
                    </div>

                    <div className="p-6 sm:p-7 flex-1 flex flex-col">
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {project.category} · {project.status}
                      </p>
                      <h3 className="mt-2 text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#111318] dark:text-white">
                        {project.name}
                      </h3>
                      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed flex-1">
                        {project.tagline}
                      </p>
                      <p className="mt-4 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {project.technologies.slice(0, 4).join(' · ')}
                      </p>
                      <div className="mt-5 pt-4 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProject(project);
                            trackEvent('project_case_study_open', {
                              project_id: project.id,
                              project_name: project.name,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111318] dark:text-white hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors whitespace-nowrap"
                        >
                          <span>View Case Study</span>
                          <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </button>
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${project.name} on GitHub`}
                          className="p-2 rounded-lg text-neutral-500 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <Github className="w-4 h-4" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. SKILLS & TECHNOLOGIES */}
        <section id="skills" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Technical Stack</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
                  Skills &amp; Engineering Depth
                </h2>
              </div>
              <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-[#141822] border border-black/[0.06] dark:border-white/[0.08]">
                {SKILLS_GROUPS.map((group, idx) => (
                  <button
                    key={group.category}
                    type="button"
                    onClick={() => setActiveSkillTab(idx)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      activeSkillTab === idx
                        ? 'bg-[#111318] dark:bg-white text-white dark:text-[#111318]'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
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
                  className="p-6 rounded-2xl bg-white dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08]"
                >
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <span className="text-sm font-medium text-[#111318] dark:text-white">
                      {skill.name}
                    </span>
                    <span className="text-sm font-medium font-num text-neutral-500 dark:text-neutral-400">
                      {skill.level}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#111318] dark:bg-[#0A84FF] transition-all duration-500 ease-out"
                      style={{ width: `${skill.level}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. EXPERIENCE, EDUCATION, CERTIFICATIONS & ROADMAP */}
        <section id="experience" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#0D1017]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
            <div className="grid lg:grid-cols-12 gap-10">
              <div className="lg:col-span-4">
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Experience</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
                  Engineering Journey
                </h2>
                <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Delivering full-stack web software, cloud infrastructure, and private business automation platforms.
                </p>
              </div>
              <div className="lg:col-span-8 space-y-8">
                {EXPERIENCE_TIMELINE.map((exp, idx) => (
                  <div key={idx} className="pb-8 border-b border-black/[0.08] dark:border-white/[0.08] last:border-none last:pb-0">
                    <p className="text-xs font-medium font-num text-neutral-500 dark:text-neutral-400">{exp.period}</p>
                    <h3 className="mt-1.5 text-xl font-medium tracking-tight text-[#111318] dark:text-white">{exp.role}</h3>
                    <p className="text-sm font-medium text-[#0071E3] dark:text-[#0A84FF] mt-0.5">{exp.organization}</p>
                    <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">{exp.summary}</p>
                    <ul className="mt-4 space-y-2">
                      {exp.highlights.map((h, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-600 dark:text-neutral-300">
                          <CheckCircle2 className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div id="education" className="grid lg:grid-cols-2 gap-10 pt-12 border-t border-black/[0.08] dark:border-white/[0.08]">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Education &amp; Learning</p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight text-[#111318] dark:text-white">Academic &amp; Technical Foundation</h3>
                <div className="mt-6 space-y-6">
                  {EDUCATION_JOURNEY.map((item, idx) => (
                    <div key={idx} className="pb-5 border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                      <p className="text-xs font-medium font-num text-neutral-500 dark:text-neutral-400">{item.period}</p>
                      <h4 className="mt-1 text-base font-medium text-[#111318] dark:text-white">{item.title}</h4>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{item.institution}</p>
                      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Achievements &amp; Certifications</p>
                <h3 className="mt-2 text-2xl font-medium tracking-tight text-[#111318] dark:text-white">Specializations &amp; Credentials</h3>
                <div className="mt-6 space-y-6">
                  {CERTIFICATIONS_LIST.map((cert, idx) => (
                    <div key={idx} className="pb-5 border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                      <p className="text-xs font-medium font-num text-neutral-500 dark:text-neutral-400">
                        {cert.issuer} · {cert.year}
                      </p>
                      <h4 className="mt-1 text-base font-medium text-[#111318] dark:text-white">{cert.title}</h4>
                      <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">{cert.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Goals & Roadmap */}
            <div id="roadmap" className="pt-12 border-t border-black/[0.08] dark:border-white/[0.08]">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Vision &amp; Roadmap</p>
              <h3 className="mt-2 text-2xl font-medium tracking-tight text-[#111318] dark:text-white">Engineering Goals</h3>
              <div className="mt-6 grid md:grid-cols-3 gap-6">
                {ROADMAP_GOALS.map((goal) => (
                  <div
                    key={goal.phase}
                    className="p-6 rounded-2xl bg-[#F6F5F2] dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08]"
                  >
                    <p className="text-xs font-medium font-num text-[#0071E3] dark:text-[#0A84FF]">{goal.phase}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{goal.horizon}</p>
                    <h4 className="mt-3 text-base font-medium text-[#111318] dark:text-white">{goal.title}</h4>
                    <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {goal.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. LIVE GITHUB ACTIVITY (100% Real API — Zero Fake Stats) */}
        <section id="github" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Open Source &amp; Activity</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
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
                  placeholder="Enter GitHub username"
                  className="flex-1 md:w-64 px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-white dark:bg-[#121620] text-sm text-[#111318] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
                <button
                  type="submit"
                  disabled={ghLoading || !ghUsername.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-sm font-medium disabled:opacity-50 whitespace-nowrap"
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
              <div className="p-8 rounded-2xl bg-white dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] text-center">
                <Github className="w-8 h-8 mx-auto text-neutral-400 mb-3" />
                <h3 className="text-base font-medium text-[#111318] dark:text-white">
                  Connect Your Real GitHub Profile
                </h3>
                <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400 max-w-lg mx-auto">
                  Enter a GitHub username above — or set your default username in the Admin CMS — to display live repositories and public activity.
                </p>
              </div>
            )}

            {ghData && (
              <div className="space-y-6">
                <div className="p-6 rounded-2xl bg-white dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <img
                      src={ghData.profile.avatarUrl}
                      alt={ghData.profile.login}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full border border-black/[0.08] dark:border-white/[0.12]"
                    />
                    <div>
                      <h3 className="text-lg font-medium text-[#111318] dark:text-white">
                        {ghData.profile.name || ghData.profile.login}
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 font-num">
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
                      className="p-5 rounded-2xl bg-white dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] hover:border-[#0071E3] dark:hover:border-[#0A84FF] transition-colors flex flex-col justify-between"
                    >
                      <div>
                        <h4 className="font-medium text-base text-[#111318] dark:text-white truncate">
                          {repo.name}
                        </h4>
                        <p className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                          {repo.description || 'No description provided.'}
                        </p>
                      </div>
                      <p className="mt-4 text-xs font-num text-neutral-500 dark:text-neutral-400">
                        {repo.language || 'Code'} · {repo.stars} Stars · {repo.forks} Forks
                      </p>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 7. BLOG & ARTICLES (Live Firestore CMS) + NEWSLETTER */}
        <section id="blog" className="py-20 lg:py-24 border-b border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#0D1017]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Engineering Notes</p>
                <h2 className="mt-2 text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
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
                  className="flex-1 md:w-64 px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-[#F6F5F2] dark:bg-[#121620] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
                <button
                  type="submit"
                  disabled={newsletterStatus === 'saving'}
                  className="px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-sm font-medium hover:opacity-90 whitespace-nowrap"
                >
                  {newsletterStatus === 'saved' ? 'Subscribed' : 'Subscribe'}
                </button>
              </form>
            </div>

            {publicBlogs.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#F6F5F2] dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] text-center">
                <BookOpen className="w-8 h-8 mx-auto text-neutral-400 mb-3" />
                <h3 className="text-base font-medium text-[#111318] dark:text-white">
                  No Published Articles Yet
                </h3>
                <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
                  Articles published inside the SAYAN NEXUS CMS appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {publicBlogs.map((post) => (
                  <article
                    key={post.id}
                    className="p-6 rounded-2xl bg-[#F6F5F2] dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] flex flex-col"
                  >
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {post.language.toUpperCase()} · /{post.slug}
                    </p>
                    <h3 className="mt-2 text-lg font-medium text-[#111318] dark:text-white">{post.title}</h3>
                    <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed flex-1">
                      {post.excerpt || DOMPurify.sanitize(post.content, { ALLOWED_TAGS: [] }).slice(0, 160)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 8. CONTACT ME */}
        <section id="contact" className="py-20 lg:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF]">Get In Touch</p>
              <h2 className="text-3xl sm:text-4xl font-medium tracking-[-0.025em] text-[#111318] dark:text-white">
                Start a Conversation
              </h2>
              <p className="text-base text-neutral-600 dark:text-neutral-300 leading-relaxed">
                Have a full-stack architecture project, web platform build, or technical collaboration in mind? Send a message directly into Sayan&apos;s workspace inbox.
              </p>
              <div className="pt-4 space-y-2.5 text-sm text-neutral-600 dark:text-neutral-300">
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
              className="lg:col-span-7 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#121620] border border-black/[0.07] dark:border-white/[0.08] space-y-5"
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
                  <label htmlFor="contact-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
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
                    className="w-full px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-[#F6F5F2] dark:bg-[#090B0F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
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
                    className="w-full px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-[#F6F5F2] dark:bg-[#090B0F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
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
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-[#F6F5F2] dark:bg-[#090B0F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
                />
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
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
                  className="w-full px-3.5 py-2.5 rounded-lg border border-black/[0.12] dark:border-white/[0.14] bg-[#F6F5F2] dark:bg-[#090B0F] text-sm focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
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
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Send className="w-4 h-4" />
                <span>{contactState === 'sending' ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Clean Quiet Footer */}
      <footer className="border-t border-black/[0.07] dark:border-white/[0.08] py-10 bg-white dark:bg-[#090B0F] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-neutral-500 dark:text-neutral-400">
          <div className="flex items-center gap-3">
            <BrandLogo compact />
            <span className="font-num">© {new Date().getFullYear()} Sayan Gain · SAYAN NEXUS</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href={resolvePublicAssetUrl('sitemap.xml')}
              className="hover:text-[#111318] dark:hover:text-white transition-colors"
            >
              Sitemap
            </a>
            <a
              href={resolvePublicAssetUrl('robots.txt')}
              className="hover:text-[#111318] dark:hover:text-white transition-colors"
            >
              Robots
            </a>
            <button
              type="button"
              onClick={() => setResumeOpen(true)}
              className="hover:text-[#111318] dark:hover:text-white transition-colors"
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
