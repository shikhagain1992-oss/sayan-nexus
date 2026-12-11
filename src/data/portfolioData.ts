import nexchatImg from '../assets/images/project_nexchat_pro_1796958725409.jpg';
import sayanAiImg from '../assets/images/project_sayan_ai_1796958723335.jpg';
import khataflowImg from '../assets/images/project_khataflow_1796958726723.jpg';
import railwayImg from '../assets/images/project_railway_automation_1796958727108.jpg';
import nexusImg from '../assets/images/project_nexus_platform_1796958726068.jpg';
import type { PortfolioProject } from '../types/nexus';

export const PORTFOLIO_PROJECTS: PortfolioProject[] = [
  {
    id: 'nexchat-pro',
    name: 'NexChat Pro',
    tagline: 'Real-time encrypted messaging, channels, and low-latency voice communication.',
    description:
      'A high-performance real-time communication suite designed for engineering teams and private organizations. Built with role-based channels, instant read receipts, structured file sharing, and responsive mobile-first messaging.',
    status: 'Live',
    category: 'Real-Time Systems',
    image: nexchatImg,
    technologies: ['TypeScript', 'React', 'Firebase Firestore', 'WebRTC', 'Cloud Functions', 'Tailwind CSS'],
    features: [
      'Real-time channel and direct messaging with read receipts and @mentions',
      'Voice message recording and low-latency peer voice sessions',
      'Access-controlled attachment delivery with revocable share tokens',
      'Offline message queue and mobile-optimized touch interactions',
    ],
    architectureHighlights: [
      'Subcollection message partitioning to stay well under Firestore document size limits',
      'Strict sender identity verification enforced in Firestore Security Rules',
      'Optimistic UI updates with deterministic timestamp ordering',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#projects',
  },
  {
    id: 'sayan-ai',
    name: 'Sayan AI',
    tagline: 'Server-secured AI productivity workspace for email drafting, synthesis, and automation.',
    description:
      'An intelligent developer and business operations assistant powered by server-side Gemini models. Drafts executive correspondence, synthesizes workspace tasks into smart reminders, and performs permission-aware semantic search.',
    status: 'Live',
    category: 'Artificial Intelligence',
    image: sayanAiImg,
    technologies: ['Gemini API', 'Node.js', 'Express', 'TypeScript', 'Structured JSON Output', 'React'],
    features: [
      'Server-side API key protection with strict input validation and schema enforcement',
      'Bilingual English and Bengali executive email composition with human-in-the-loop review',
      'Contextual smart reminders derived from live deadlines, tasks, and invoices',
      'Approval-gated workflow automation rules for sensitive business actions',
    ],
    architectureHighlights: [
      'Zero browser exposure of model credentials using Express server routes',
      'Deterministic JSON Schema responses via @google/genai Type definitions',
      'Graceful error propagation and retry resilience',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#projects',
  },
  {
    id: 'khataflow',
    name: 'Shop / KhataFlow',
    tagline: 'Double-entry retail ledger, GST invoicing, UPI payment tracking, and cashflow intelligence.',
    description:
      'A complete business finance and shop ledger platform built for Indian retail merchants and freelancers. Combines double-entry bookkeeping, automated GST invoice calculation, UPI QR code generation, and bank reconciliation.',
    status: 'Active Development',
    category: 'FinTech & Accounting',
    image: khataflowImg,
    technologies: ['TypeScript', 'Cloud Firestore', 'Double-Entry Ledger', 'Recharts', 'UPI Deep Links', 'CSV Export'],
    features: [
      'Balanced double-entry ledger verifying Debits equal Credits across every transaction',
      'Automated GST invoice generation with printable tax-compliant layouts',
      'Instant UPI payment QR codes and manual bank statement CSV reconciliation',
      'Real-time Profit & Loss statements and multi-currency formatting (INR / USD)',
    ],
    architectureHighlights: [
      'Pure unit-tested financial calculation engine decoupled from UI rendering',
      'Immutable transaction audit trail with Admin-restricted deletion rules',
      'Zero fabricated numbers — every KPI reflects live verified ledger records',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#projects',
  },
  {
    id: 'railway-automation',
    name: 'Railway Automation System',
    tagline: 'Smart signaling simulation, route telemetry, and automated scheduling architecture.',
    description:
      'An engineering-focused railway signaling and automation control concept designed to model block occupancy, track switching safety interlocks, and real-time schedule dispatch visualization.',
    status: 'Architecture Preview',
    category: 'Systems & Automation',
    image: railwayImg,
    technologies: ['TypeScript', 'State Machines', 'Real-Time Telemetry', 'SVG Visualization', 'Node.js'],
    features: [
      'Deterministic finite-state safety interlocking rules preventing route conflicts',
      'Real-time track block occupancy monitoring and signal state transitions',
      'Automated timetable conflict detection and dispatch alert logging',
      'Clean high-contrast control room interface inspired by industrial instrumentation',
    ],
    architectureHighlights: [
      'Safety-first state machine guards verified with automated unit tests',
      'Low-overhead vector diagram rendering optimized for desktop and tablet consoles',
      'Event-sourced telemetry log for full post-incident auditability',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#projects',
  },
  {
    id: 'personal-website-portfolio',
    name: 'Personal Website & Portfolio',
    tagline: 'Unified developer showcase and private cloud business OS — SAYAN NEXUS.',
    description:
      'The flagship SAYAN NEXUS platform combining a high-contrast Apple & Netflix-inspired public engineering portfolio with a zero-trust private management suite covering Document Vault, CRM, Projects, Finance, Analytics, and CMS.',
    status: 'Live',
    category: 'Full-Stack Platform',
    image: nexusImg,
    technologies: ['React 19', 'TypeScript', 'Tailwind CSS v4', 'Firebase Auth & Firestore', 'Express', 'GitHub Pages'],
    features: [
      'Dual Light & Dark theme architecture with Apple Blue and Deep Navy design tokens',
      'Multi-file Document Vault with Document Groups, ZIP export, and re-auth security',
      'Super Admin RBAC portal with email whitelist and registration request workflow',
      'GitHub Pages subpath compatibility with automated GitHub Actions deployment',
    ],
    architectureHighlights: [
      'Hardened Eight-Pillar Firestore Security Rules audited with ESLint security plugin',
      'Full SEO suite with dynamic sitemap.xml, robots.txt, Open Graph, and JSON-LD',
      'Bilingual English and Bengali support with persistent user layout preferences',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#home',
  },
  {
    id: 'future-projects',
    name: 'Future Projects — Coming Soon',
    tagline: 'Next-generation cloud infrastructure, edge automation, and developer tooling in R&D.',
    description:
      'Dedicated incubator track for upcoming engineering products from Sayan Gain. Exploring offline-first mobile sync engines, developer observability dashboards, and privacy-preserving document intelligence.',
    status: 'Coming Soon',
    category: 'Research & Roadmap',
    technologies: ['Edge Computing', 'WebAssembly', 'Distributed Sync', 'Cloud Security', 'AI Agents'],
    features: [
      'Offline-first local-to-cloud encrypted synchronization engine',
      'Zero-knowledge client-side vault backup verification tools',
      'Multi-tenant client delivery portals with live milestone sign-off',
      'Open-source TypeScript developer utilities and starter templates',
    ],
    architectureHighlights: [
      'Designed around strict security boundaries and mobile-first speed',
      'Incremental architecture releases documented openly on GitHub',
    ],
    githubUrl: 'https://github.com',
    liveUrl: '#roadmap',
  },
];

export const SKILLS_GROUPS = [
  {
    category: 'Frontend Engineering',
    items: [
      { name: 'HTML5, CSS3 & Modern JavaScript (ES Modules)', level: 95 },
      { name: 'TypeScript & React Architecture', level: 92 },
      { name: 'Tailwind CSS & Responsive Design Systems', level: 94 },
      { name: 'Accessibility (WCAG AA) & Web Performance', level: 88 },
    ],
  },
  {
    category: 'Backend & Cloud Infrastructure',
    items: [
      { name: 'Firebase Auth, Cloud Firestore & Security Rules', level: 93 },
      { name: 'Node.js, Express & REST API Design', level: 90 },
      { name: 'Firebase Cloud Functions & Serverless Workflows', level: 86 },
      { name: 'Cloudinary Signed Media Pipelines', level: 85 },
    ],
  },
  {
    category: 'AI, DevOps & Security',
    items: [
      { name: 'Gemini API Integration & Structured Outputs', level: 89 },
      { name: 'RBAC, Zero-Trust Rules & Input Sanitization', level: 91 },
      { name: 'Git, GitHub Actions & GitHub Pages CI/CD', level: 92 },
      { name: 'SEO, Schema.org JSON-LD & Core Web Vitals', level: 87 },
    ],
  },
];

export const EXPERIENCE_TIMELINE = [
  {
    period: '2024 — Present',
    role: 'Independent Full-Stack Developer & Systems Architect',
    organization: 'SAYAN NEXUS Studio',
    summary:
      'Architecting end-to-end web applications, cloud business tools, real-time communication platforms, and double-entry financial systems for clients and proprietary products.',
    highlights: [
      'Engineered multi-module Firebase + TypeScript business operating systems with strict RBAC.',
      'Designed responsive Apple-inspired interfaces optimized for both desktop workstations and low-memory mobile devices.',
      'Integrated server-side Gemini AI assistants, signed media pipelines, and automated GitHub Pages CI/CD workflows.',
    ],
  },
  {
    period: '2022 — 2024',
    role: 'Full-Stack Web & Cloud Application Builder',
    organization: 'Product Engineering & Client Delivery',
    summary:
      'Built custom retail ledger software (KhataFlow), interactive chat prototypes (NexChat Pro), and automation systems focusing on security, clean modular code, and maintainable deployments.',
    highlights: [
      'Delivered client web applications with SEO optimization, structured metadata, and high Lighthouse performance.',
      'Implemented automated invoice workflows, client CRM tracking, and cloud document archival systems.',
    ],
  },
];

export const EDUCATION_JOURNEY = [
  {
    period: 'Continuous Specialization',
    title: 'Cloud Security, Firebase Architecture & Applied AI Systems',
    institution: 'Self-Directed Engineering & Production Systems',
    detail:
      'Deep focus on Zero-Trust Firestore Security Rules, role-based authorization architectures, double-entry accounting systems, and production Gemini API integrations.',
  },
  {
    period: 'Core Foundation',
    title: 'Full-Stack Web Engineering & Software Systems',
    institution: 'Computer Science & Modern Web Curriculum',
    detail:
      'Mastered modular JavaScript/TypeScript, data structures, responsive CSS architecture, RESTful backend engineering, and Git-based collaborative workflows.',
  },
];

export const CERTIFICATIONS_LIST = [
  {
    title: 'Full-Stack Web & Modern JavaScript Architecture',
    issuer: 'Verified Engineering Portfolio Track',
    year: '2024',
    detail: 'Modular ES architectures, responsive UI systems, and production deployment.',
  },
  {
    title: 'Cloud Database Design & Zero-Trust Security Rules',
    issuer: 'Firebase & Cloud Architecture Practice',
    year: '2025',
    detail: 'Normalized Firestore modeling, ABAC/RBAC security rules, and backend token verification.',
  },
  {
    title: 'Applied Generative AI & Server-Side Integration',
    issuer: 'Modern AI Engineering Practice',
    year: '2026',
    detail: 'Structured JSON outputs, human-in-the-loop workflows, and secure server proxy design.',
  },
];

export const ROADMAP_GOALS = [
  {
    phase: '01. Foundation & Public Presence',
    horizon: 'Current Milestone',
    title: 'SAYAN NEXUS Platform & GitHub Pages Launch',
    description:
      'Unify public developer portfolio, live GitHub activity, bilingual CMS, and private RBAC business operations in one maintainable repository.',
  },
  {
    phase: '02. Financial & Vault Automation',
    horizon: 'Next Quarter',
    title: 'Automated Bank Reconciliation & Cloud Functions',
    description:
      'Expand KhataFlow accounting workflows, encrypted scheduled Firestore backups, and Cloudinary signed document lifecycle automation.',
  },
  {
    phase: '03. Scalable SaaS Products',
    horizon: 'Long-Term Vision',
    title: 'Commercial Releases of NexChat Pro & KhataFlow',
    description:
      'Transition core internal engineering modules into standalone multi-tenant products serving teams and small businesses across India and globally.',
  },
];

export const I18N_COPY = {
  en: {
    heroKicker: 'Full-Stack Developer · Cloud Systems Architect',
    heroTitle: 'Building secure, refined web platforms and cloud business systems.',
    heroSubtitle:
      'I am Sayan Gain — a Full-Stack Developer crafting responsive interfaces, Firebase-powered architectures, and practical software products under SAYAN NEXUS.',
    exploreProjects: 'Explore Projects',
    openPortal: 'Portal Login',
    contactMe: 'Contact Me',
    aboutHeading: 'Engineering with clarity, restraint, and security.',
    aboutBody:
      'I design and build full-stack web applications that pair Apple-grade minimalism with dependable cloud engineering. From real-time messaging platforms and AI workflows to double-entry accounting systems and hardened Firebase security rules, every system I ship is built to perform cleanly on both desktop workstations and everyday mobile devices.',
  },
  bn: {
    heroKicker: 'ফুল-স্ট্যাক ডেভেলপার · ক্লাউড সিস্টেম আর্কিটেক্ট',
    heroTitle: 'নিরাপদ, আধুনিক ওয়েব প্ল্যাটফর্ম এবং ক্লাউড বিজনেস সিস্টেম নির্মাণ।',
    heroSubtitle:
      'আমি সায়ন গাইন — একজন ফুল-স্ট্যাক ডেভেলপার। SAYAN NEXUS-এর অধীনে আমি আধুনিক ইন্টারফেস, Firebase আর্কিটেকচার এবং কার্যকরী সফটওয়্যার তৈরি করি।',
    exploreProjects: 'প্রজেক্ট দেখুন',
    openPortal: 'পোর্টাল লগইন',
    contactMe: 'যোগাযোগ করুন',
    aboutHeading: 'স্পষ্টতা, শৃঙ্খলা এবং নিরাপত্তার সাথে সফটওয়্যার ইঞ্জিনিয়ারিং।',
    aboutBody:
      'আমি এমন ফুল-স্ট্যাক ওয়েব অ্যাপ্লিকেশন তৈরি করি যা আধুনিক মিনিমাল ডিজাইন এবং নির্ভরযোগ্য ক্লাউড ইঞ্জিনিয়ারিংয়ের সমন্বয় ঘটায়। রিয়েল-টাইম চ্যাট, এআই ওয়ার্কফ্লো থেকে শুরু করে ডাবল-এন্ট্রি অ্যাকাউন্টিং ও সুরক্ষিত Firebase সিস্টেম — প্রতিটি কাজ ডেস্কটপ এবং মোবাইলের জন্য সমানভাবে অপ্টিমাইজড।',
  },
} as const;
