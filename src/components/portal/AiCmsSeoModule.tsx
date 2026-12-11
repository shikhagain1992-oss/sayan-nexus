import React, { useState } from 'react';
import {
  Sparkles,
  Mail,
  Bell,
  Workflow,
  Globe,
  FileEdit,
  Link2,
  CheckCircle2,
  AlertTriangle,
  Camera,
  Copy,
  ShieldAlert,
} from 'lucide-react';
import DOMPurify from 'dompurify';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { fetchNexusApi, resolvePublicAssetUrl } from '../../lib/apiClient';
import { useNexus } from '../../context/NexusContext';
import { ProfilePhotoFrame } from '../common/BrandLogo';
import { generateSafeDocId, slugifyText } from '../../utils/nexusLogic';

interface AiCmsSeoModuleProps {
  mode: 'ai' | 'cms_seo';
}

export function AiCmsSeoModule({ mode }: AiCmsSeoModuleProps) {
  const {
    user,
    isAdmin,
    language,
    tasks,
    invoices,
    clients,
    projects,
    automationRules,
    cmsProfile,
    allBlogs,
    contactMessages,
    refreshWorkspaceData,
    refreshPublicContent,
    logActivity,
  } = useNexus();

  // AI Email Writer State (Server-side Gemini API — human reviews before sending)
  const [recipient, setRecipient] = useState('');
  const [purpose, setPurpose] = useState('');
  const [tone, setTone] = useState('professional');
  const [emailDraft, setEmailDraft] = useState<{ subject: string; body: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');

  // AI Smart Reminders
  const [reminders, setReminders] = useState<
    { title: string; detail: string; priority: string; requiresApproval: boolean }[]
  >([]);
  const [remindersBusy, setRemindersBusy] = useState(false);

  // Workflow Automation Rule
  const [ruleName, setRuleName] = useState('');
  const [ruleTrigger, setRuleTrigger] = useState('Invoice becomes overdue');
  const [ruleAction, setRuleAction] = useState('Draft reminder email for human approval');
  const [ruleRequiresApproval, setRuleRequiresApproval] = useState(true);

  // CMS & SEO Profile Editor State
  const [heroTitle, setHeroTitle] = useState(cmsProfile?.heroTitle || '');
  const [heroSubtitle, setHeroSubtitle] = useState(cmsProfile?.heroSubtitle || '');
  const [aboutBioEn, setAboutBioEn] = useState(cmsProfile?.aboutBioEn || '');
  const [aboutBioBn, setAboutBioBn] = useState(cmsProfile?.aboutBioBn || '');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(cmsProfile?.profilePhotoUrl || '');
  const [githubUsername, setGithubUsername] = useState(cmsProfile?.githubUsername || '');
  const [metaTitle, setMetaTitle] = useState(cmsProfile?.metaTitle || 'SAYAN NEXUS — Sayan Gain | Full-Stack Developer');
  const [metaDescription, setMetaDescription] = useState(
    cmsProfile?.metaDescription || 'Full-stack engineering portfolio and private cloud business operating system by Sayan Gain.'
  );
  const [keywords, setKeywords] = useState(cmsProfile?.keywords || 'Sayan Gain, Full-Stack Developer, Firebase, SAYAN NEXUS');
  const [cmsSaved, setCmsSaved] = useState('');

  // Blog Post Editor
  const [blogTitle, setBlogTitle] = useState('');
  const [blogSlug, setBlogSlug] = useState('');
  const [blogLang, setBlogLang] = useState<'en' | 'bn'>('en');
  const [blogStatus, setBlogStatus] = useState<'draft' | 'scheduled' | 'published'>('draft');
  const [blogContent, setBlogContent] = useState('');
  const [blogPreview, setBlogPreview] = useState(false);

  // SEO Broken Link Checker
  const [linksInput, setLinksInput] = useState('https://github.com\nhttps://firebase.google.com');
  const [linkResults, setLinkResults] = useState<{ url: string; ok: boolean; status: number; note: string }[]>([]);
  const [checkingLinks, setCheckingLinks] = useState(false);

  const handleGenerateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiBusy(true);
    setAiError('');
    try {
      const resp = await fetchNexusApi<{ subject?: string; body?: string }>('/api/ai/email', {
        method: 'POST',
        requireAuth: true,
        body: { recipient, purpose, tone, language },
      });
      if (!resp.ok || !resp.data) {
        setAiError(resp.error || 'AI service returned an error.');
      } else {
        setEmailDraft({ subject: resp.data.subject || '', body: resp.data.body || '' });
      }
    } finally {
      setAiBusy(false);
    }
  };

  const handleGenerateReminders = async () => {
    setRemindersBusy(true);
    setAiError('');
    try {
      const resp = await fetchNexusApi<{
        reminders?: { title: string; detail: string; priority: string; requiresApproval: boolean }[];
      }>('/api/ai/reminders', {
        method: 'POST',
        requireAuth: true,
        body: {
          tasks: tasks.map((t) => ({ title: t.title, status: t.status, dueDate: t.dueDate, priority: t.priority })),
          invoices: invoices.map((i) => ({ invoiceNumber: i.invoiceNumber, client: i.clientName, status: i.status, dueDate: i.dueDate })),
          clients: clients.map((c) => ({ name: c.name, stage: c.stage, followUpDate: c.followUpDate })),
          projects: projects.map((p) => ({ name: p.name, status: p.status, deadline: p.deadline })),
        },
      });
      if (!resp.ok || !resp.data) {
        setAiError(resp.error || 'Smart reminders failed.');
      } else {
        setReminders(resp.data.reminders || []);
      }
    } finally {
      setRemindersBusy(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !ruleName.trim()) return;
    const id = generateSafeDocId('rule');
    await setDoc(doc(db, 'automationRules', id), {
      ownerId: user.uid,
      name: ruleName.trim().slice(0, 160),
      trigger: ruleTrigger.slice(0, 120),
      action: ruleAction.slice(0, 240),
      requiresApproval: ruleRequiresApproval,
      enabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setRuleName('');
    await logActivity('automation', `Added workflow rule "${ruleName.trim()}"`);
    await refreshWorkspaceData();
  };

  const handlePhotoFileUpload = async (file: File | undefined) => {
    if (!file) return;
    // Try Cloudinary signed upload first if configured on server
    try {
      const signResp = await fetchNexusApi<{
        configured?: boolean;
        cloudName?: string;
        apiKey?: string;
        timestamp?: number;
        folder?: string;
        signature?: string;
      }>('/api/cloudinary/sign', {
        method: 'POST',
        requireAuth: true,
        body: { folder: 'sayan-nexus/profile' },
      });
      const signData = signResp.data;
      if (signResp.ok && signData?.configured && signData.cloudName && signData.signature) {
        const form = new FormData();
        form.append('file', file);
        form.append('api_key', signData.apiKey || '');
        form.append('timestamp', String(signData.timestamp));
        form.append('signature', signData.signature);
        form.append('folder', signData.folder || 'sayan-nexus/profile');
        const up = await fetch(`https://api.cloudinary.com/v1_1/${signData.cloudName}/image/upload`, {
          method: 'POST',
          body: form,
        });
        if (up.ok) {
          const uploaded = await up.json();
          setProfilePhotoUrl(uploaded.secure_url);
          setCmsSaved('Uploaded real profile photo to Cloudinary. Click "Publish Website Settings" to save.');
          return;
        }
      }
    } catch {
      // Fallback guidance below
    }
    setCmsSaved(
      'Cloudinary is not configured yet. To persist your real photograph across deployments, either paste an HTTPS image URL below or save your file to public/assets/images/profile-photo.jpg in GitHub.'
    );
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    await setDoc(doc(db, 'websiteContent', 'main'), {
      section: 'main',
      heroTitle: heroTitle.trim().slice(0, 180),
      heroSubtitle: heroSubtitle.trim().slice(0, 400),
      aboutBioEn: aboutBioEn.trim().slice(0, 3000),
      aboutBioBn: aboutBioBn.trim().slice(0, 3000),
      profilePhotoUrl: profilePhotoUrl.trim().slice(0, 1500),
      githubUsername: githubUsername.trim().slice(0, 80),
      metaTitle: metaTitle.trim().slice(0, 120),
      metaDescription: metaDescription.trim().slice(0, 240),
      keywords: keywords.trim().slice(0, 500),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    document.title = metaTitle.trim() || 'SAYAN NEXUS — Sayan Gain';
    setCmsSaved('Published website content, profile photograph, and SEO metadata to Cloud Firestore.');
    await logActivity('cms', 'Updated public portfolio CMS & SEO settings');
    await refreshPublicContent();
  };

  const handlePublishBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !blogTitle.trim() || !blogContent.trim()) return;
    const id = generateSafeDocId('post');
    const slug = slugifyText(blogSlug || blogTitle) || id;
    const cleanHtml = DOMPurify.sanitize(blogContent);
    await setDoc(doc(db, 'blogPosts', id), {
      ownerId: user.uid,
      title: blogTitle.trim().slice(0, 200),
      slug: slug.slice(0, 160),
      excerpt: DOMPurify.sanitize(blogContent, { ALLOWED_TAGS: [] }).slice(0, 240),
      content: cleanHtml.slice(0, 15000),
      language: blogLang,
      status: blogStatus,
      publishDate: new Date().toISOString().split('T')[0],
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setBlogTitle('');
    setBlogSlug('');
    setBlogContent('');
    await logActivity('cms', `Saved blog article "${blogTitle.trim()}" (${blogStatus})`);
    await Promise.all([refreshWorkspaceData(), refreshPublicContent()]);
  };

  const handleCheckLinks = async () => {
    const urls = linksInput
      .split('\n')
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 10);
    if (urls.length === 0) return;
    setCheckingLinks(true);
    try {
      const resp = await fetchNexusApi<{ results?: { url: string; ok: boolean; status: number; note: string }[] }>(
        '/api/seo/check-links',
        {
          method: 'POST',
          requireAuth: true,
          body: { urls },
        }
      );
      if (resp.ok && resp.data?.results) {
        setLinkResults(resp.data.results);
      } else {
        setLinkResults(
          urls.map((u) => ({
            url: u,
            ok: false,
            status: resp.status,
            note: resp.error || 'Link checker unavailable',
          }))
        );
      }
    } finally {
      setCheckingLinks(false);
    }
  };

  if (mode === 'ai') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            AI Assistance &amp; Workflow Automation
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Powered by server-side Gemini API · Human review before sending · Approval gates for sensitive automation
          </p>
        </div>

        {aiError && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
            {aiError}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* AI Email Writer */}
          <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0071E3]" />
              <h2 className="text-base font-semibold">AI Email Writer (Human Review Required)</h2>
            </div>

            <form onSubmit={handleGenerateEmail} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="Recipient name / client"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                />
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  aria-label="Email tone"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                >
                  <option value="professional">Professional &amp; Concise</option>
                  <option value="warm">Warm &amp; Collaborative</option>
                  <option value="firm">Firm Payment Follow-up</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Describe what the email should communicate..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
              <button
                type="submit"
                disabled={aiBusy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>{aiBusy ? 'Drafting with Gemini...' : 'Generate Draft for Review'}</span>
              </button>
            </form>

            {emailDraft && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-xs font-medium text-slate-500">Review &amp; Edit Before Sending</p>
                <input
                  type="text"
                  value={emailDraft.subject}
                  onChange={(e) => setEmailDraft({ ...emailDraft, subject: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-semibold"
                />
                <textarea
                  rows={6}
                  value={emailDraft.body}
                  onChange={(e) => setEmailDraft({ ...emailDraft, body: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm leading-relaxed"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(`Subject: ${emailDraft.subject}\n\n${emailDraft.body}`)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Draft</span>
                  </button>
                  <a
                    href={`mailto:?subject=${encodeURIComponent(emailDraft.subject)}&body=${encodeURIComponent(emailDraft.body)}`}
                    className="px-3.5 py-2 rounded-lg bg-[#0B1324] dark:bg-white text-white dark:text-[#0B1324] text-xs font-medium"
                  >
                    Open in Mail Client
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* AI Smart Reminders */}
          <div className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#0071E3]" />
                <h2 className="text-base font-semibold">AI Smart Reminders</h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateReminders}
                disabled={remindersBusy}
                className="px-3 py-1.5 rounded-lg bg-[#0071E3] text-white text-xs font-medium disabled:opacity-50"
              >
                {remindersBusy ? 'Analyzing...' : 'Analyze Live Data'}
              </button>
            </div>
            {reminders.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Click &ldquo;Analyze Live Data&rdquo; to inspect your real Firestore tasks, overdue invoices, and client follow-ups with Gemini.
              </p>
            ) : (
              <div className="space-y-3">
                {reminders.map((r, i) => (
                  <div key={i} className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-mono text-[#0071E3]">{r.priority.toUpperCase()}</p>
                    <p className="text-sm font-semibold mt-0.5">{r.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.detail}</p>
                    {r.requiresApproval && (
                      <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Requires manual approval before execution
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Workflow Automation Rules */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Workflow className="w-5 h-5 text-[#0071E3]" />
            <h2 className="text-base font-semibold">Workflow Automation Rules</h2>
          </div>

          {isAdmin && (
            <form onSubmit={handleCreateRule} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="Rule name"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
              <input
                type="text"
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value)}
                placeholder="Trigger condition"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
              <input
                type="text"
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value)}
                placeholder="Automated action"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium"
              >
                Save Rule
              </button>
              <label className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={ruleRequiresApproval}
                  onChange={(e) => setRuleRequiresApproval(e.target.checked)}
                />
                <span>Require explicit Admin approval before executing financial, security, or client-facing actions</span>
              </label>
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {automationRules.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No automation rules configured yet.</p>
            ) : (
              automationRules.map((rule) => (
                <div key={rule.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">{rule.name}</p>
                    <p className="text-xs text-slate-500">
                      When: {rule.trigger} → Then: {rule.action}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">
                    {rule.requiresApproval ? 'Approval Gate ON' : 'Auto'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // CMS & SEO Suite
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
          CMS, Profile Photograph &amp; SEO Studio
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage Sayan Gain&apos;s real photograph, bilingual portfolio copy, blog posts, SEO metadata, and link checks
        </p>
      </div>

      {cmsSaved && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-300">
          {cmsSaved}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Profile Photo & Website Settings */}
        <form
          onSubmit={handleSaveCms}
          className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#0071E3]" />
            <h2 className="text-base font-semibold">Portfolio Content, Profile Photograph &amp; SEO</h2>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800">
            <ProfilePhotoFrame photoUrl={profilePhotoUrl} size="sm" showUploadHint={false} />
            <div className="flex-1 space-y-2 w-full">
              <label className="block text-xs font-medium">Owner&apos;s Real Profile Photograph URL</label>
              <input
                type="url"
                value={profilePhotoUrl}
                onChange={(e) => setProfilePhotoUrl(e.target.value)}
                placeholder="https://... or leave blank to use assets/images/profile-photo.jpg"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
              />
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] cursor-pointer hover:underline">
                <Camera className="w-3.5 h-3.5" />
                <span>Upload Real Photo via Cloudinary</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoFileUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Hero Headline</label>
              <input
                type="text"
                value={heroTitle}
                onChange={(e) => setHeroTitle(e.target.value)}
                placeholder="Default headline..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Live GitHub Username</label>
              <input
                type="text"
                value={githubUsername}
                onChange={(e) => setGithubUsername(e.target.value)}
                placeholder="e.g. sayan-gain"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">About Me Bio (English)</label>
            <textarea
              rows={2}
              value={aboutBioEn}
              onChange={(e) => setAboutBioEn(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">About Me Bio (বাংলা / Bengali)</label>
            <textarea
              rows={2}
              value={aboutBioBn}
              onChange={(e) => setAboutBioBn(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs font-semibold">SEO Meta Title, Description &amp; Keywords</p>
            <input
              type="text"
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              placeholder="Meta title"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <textarea
              rows={2}
              value={metaDescription}
              onChange={(e) => setMetaDescription(e.target.value)}
              placeholder="Meta description"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="SEO Keywords"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </div>

          {isAdmin && (
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              Publish Website Settings
            </button>
          )}
        </form>

        {/* SEO Broken Link Checker & Contact Inbox */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#0071E3]" />
                <span>Live Broken Link Checker</span>
              </h2>
              <div className="flex gap-3 text-xs">
                <a
                  href={resolvePublicAssetUrl('sitemap.xml')}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0071E3] hover:underline"
                >
                  sitemap.xml
                </a>
                <a
                  href={resolvePublicAssetUrl('robots.txt')}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0071E3] hover:underline"
                >
                  robots.txt
                </a>
              </div>
            </div>
            <textarea
              rows={3}
              value={linksInput}
              onChange={(e) => setLinksInput(e.target.value)}
              placeholder="Enter one public https:// URL per line..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-xs font-mono"
            />
            <button
              type="button"
              onClick={handleCheckLinks}
              disabled={checkingLinks}
              className="px-3.5 py-2 rounded-lg bg-[#0B1324] dark:bg-[#0A84FF] text-white text-xs font-medium disabled:opacity-50"
            >
              {checkingLinks ? 'Checking URLs...' : 'Run Link Audit'}
            </button>

            {linkResults.length > 0 && (
              <ul className="space-y-1.5 pt-2 text-xs font-mono">
                {linkResults.map((r) => (
                  <li key={r.url} className="flex items-center justify-between gap-2">
                    <span className="truncate">{r.url}</span>
                    <span className={`inline-flex items-center gap-1 shrink-0 ${r.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {r.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                      {r.note}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-base font-semibold">Portfolio Contact Inbox ({contactMessages.length})</h2>
            {contactMessages.length === 0 ? (
              <p className="text-xs text-slate-500">No portfolio contact messages received yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {contactMessages.map((m) => (
                  <div key={m.id} className="py-2.5">
                    <p className="text-xs font-semibold">{m.subject}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {m.name} ({m.email}) · {m.status}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{m.message}</p>
                    {m.status === 'unread' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'contactMessages', m.id), { status: 'read' });
                          await refreshWorkspaceData();
                        }}
                        className="mt-1 text-[11px] text-[#0071E3] hover:underline"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Blog & Article Editor */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-[#0071E3]" />
            <span>Blog &amp; Article CMS Editor (Sanitized HTML + Bilingual)</span>
          </h2>
          <button
            type="button"
            onClick={() => setBlogPreview((p) => !p)}
            className="text-xs font-medium text-[#0071E3] hover:underline"
          >
            {blogPreview ? 'Edit Source' : 'Preview Sanitized Output'}
          </button>
        </div>

        {isAdmin && (
          <form onSubmit={handlePublishBlog} className="space-y-3">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={blogTitle}
                onChange={(e) => {
                  setBlogTitle(e.target.value);
                  setBlogSlug(slugifyText(e.target.value));
                }}
                placeholder="Article title"
                className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
              <input
                type="text"
                value={blogSlug}
                onChange={(e) => setBlogSlug(slugifyText(e.target.value))}
                placeholder="seo-url-slug"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={blogLang}
                  onChange={(e) => setBlogLang(e.target.value as 'en' | 'bn')}
                  aria-label="Article language"
                  className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-xs"
                >
                  <option value="en">EN</option>
                  <option value="bn">BN</option>
                </select>
                <select
                  value={blogStatus}
                  onChange={(e) => setBlogStatus(e.target.value as 'draft' | 'scheduled' | 'published')}
                  aria-label="Article status"
                  className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                </select>
              </div>
            </div>

            {blogPreview ? (
              <div
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060B18] prose dark:prose-invert max-w-none text-sm"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(blogContent) }}
              />
            ) : (
              <textarea
                rows={4}
                required
                value={blogContent}
                onChange={(e) => setBlogContent(e.target.value)}
                placeholder="Write article content (HTML sanitized automatically via DOMPurify before publishing)..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
            )}

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium"
            >
              Save Article
            </button>
          </form>
        )}

        {allBlogs.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
            {allBlogs.map((post) => (
              <div key={post.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="font-semibold text-sm text-[#0B1324] dark:text-white">{post.title}</span>
                  <span className="ml-2 font-mono text-slate-500">/{post.slug} · v{post.version}</span>
                </div>
                <span className="font-mono uppercase text-slate-500">{post.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
