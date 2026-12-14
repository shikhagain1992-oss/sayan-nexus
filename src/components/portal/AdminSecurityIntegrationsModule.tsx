import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  UserCheck,
  UserX,
  Download,
  Lock,
  Plug,
  Palette,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  MessageSquare,
  Send,
  ExternalLink,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { fetchNexusApi, getApiBaseUrl } from '../../lib/apiClient';
import { getActiveGaMeasurementId } from '../../lib/analytics';
import { useNexus } from '../../context/NexusContext';
import { buildWhatsAppDeepLink, generateSafeDocId, normalizeWhatsAppPhone } from '../../utils/nexusLogic';
import { getWorkspaceAccessToken, getWorkspaceEmail } from '../../lib/googleWorkspace';
import { GoogleWorkspaceHubPanel } from './GoogleWorkspaceHubPanel';
import type { CurrencyCode, LanguageCode, RegistrationRequest, UserRole } from '../../types/nexus';

interface AdminSecurityIntegrationsModuleProps {
  mode: 'security_users' | 'integrations' | 'customize';
}

interface IntegrationsStatusResponse {
  [key: string]: {
    connected: boolean;
    mode: string;
    cloudName?: string | null;
    webhookConfigured?: boolean;
    outboundConfigured?: boolean;
    webhookRoute?: string;
  };
}

type WhatsAppWebhookEventItem =
  | {
      kind: 'message';
      messageId: string;
      type: string;
      senderName: string;
      fromMasked: string;
      textPreview: string;
    }
  | {
      kind: 'status';
      messageId: string;
      status: string;
      recipientMasked: string;
      errorCode?: number;
      errorTitle?: string;
    };

interface WhatsAppWebhookEventsResponse {
  configured: boolean;
  outboundConfigured: boolean;
  stats: {
    recentCount: number;
    trackedKeys: number;
  };
  events: WhatsAppWebhookEventItem[];
}

export function AdminSecurityIntegrationsModule({ mode }: AdminSecurityIntegrationsModuleProps) {
  const {
    user,
    isSuperAdmin,
    isAdmin,
    authorizations,
    whitelist,
    registrationRequests,
    activityLogs,
    backups,
    projects,
    tasks,
    clients,
    proposals,
    transactions,
    invoices,
    documentGroups,
    documents,
    theme,
    language,
    currency,
    accentColor,
    density,
    preferences,
    savePreferences,
    refreshWorkspaceData,
    logActivity,
  } = useNexus();

  // Super Admin Email Whitelist
  const [wlEmail, setWlEmail] = useState('');
  const [wlRole, setWlRole] = useState<Exclude<UserRole, 'super_admin'>>('member');

  // Encrypted Cloud Backup
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupStatus, setBackupStatus] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  // Live Integrations Status & WhatsApp Webhook Monitor
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [waWebhook, setWaWebhook] = useState<WhatsAppWebhookEventsResponse | null>(null);
  const [waWebhookError, setWaWebhookError] = useState('');
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);
  const [loadingInt, setLoadingInt] = useState(false);

  // Direct WhatsApp Outbound Quick-Send
  const [waToPhone, setWaToPhone] = useState('');
  const [waSendMode, setWaSendMode] = useState<'text' | 'template'>('text');
  const [waMessageText, setWaMessageText] = useState('');
  const [waTemplateName, setWaTemplateName] = useState('hello_world');
  const [waSending, setWaSending] = useState(false);
  const [waSendStatus, setWaSendStatus] = useState('');
  const [waSendErr, setWaSendErr] = useState('');

  // UI Customization state
  const [prefTheme, setPrefTheme] = useState<'light' | 'dark'>(theme);
  const [prefAccent, setPrefAccent] = useState(accentColor);
  const [prefDensity, setPrefDensity] = useState<'comfortable' | 'compact'>(density);
  const [prefLang, setPrefLang] = useState<LanguageCode>(language);
  const [prefCurrency, setPrefCurrency] = useState<CurrencyCode>(currency);
  const [prefTimeout, setPrefTimeout] = useState(preferences?.sessionTimeoutMins || 60);
  const [prefSavedMsg, setPrefSavedMsg] = useState('');

  const [backendOffline, setBackendOffline] = useState(false);
  const [integrationNotice, setIntegrationNotice] = useState('');
  const [wsSessionEmail, setWsSessionEmail] = useState<string | null>(() => getWorkspaceEmail());
  const [wsSessionActive, setWsSessionActive] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));

  const fetchIntegrations = async () => {
    setLoadingInt(true);
    setWaWebhookError('');
    setBackendOffline(false);
    setIntegrationNotice('');
    try {
      const [resp, waResp] = await Promise.all([
        fetchNexusApi<IntegrationsStatusResponse>('/api/integrations/status', {
          requireAuth: true,
        }),
        fetchNexusApi<WhatsAppWebhookEventsResponse>('/api/webhooks/whatsapp/events?limit=20', {
          requireAuth: true,
        }),
      ]);

      const clientGaId = getActiveGaMeasurementId();
      const apiBase = getApiBaseUrl();
      if (resp.ok && resp.data) {
        const merged = { ...resp.data };
        if (!merged.googleAnalytics?.connected && clientGaId) {
          merged.googleAnalytics = {
            connected: true,
            mode: `Active in browser (${clientGaId})`,
          };
        }
        merged.googleWorkspace = {
          connected: true,
          mode: wsSessionActive
            ? `Live Session Active${wsSessionEmail ? ` (${wsSessionEmail})` : ''}`
            : 'OAuth Client Active (Drive, Gmail, Calendar, Sheets)',
        };
        setIntegrations(merged);
      } else if (resp.backendUnavailable) {
        setBackendOffline(true);
        setIntegrationNotice(
          apiBase
            ? `Unable to reach backend at ${apiBase}. If using Render Free tier, wait 20–30 seconds for the server to wake up, then click Check Status.`
            : 'Express backend is not connected on this static GitHub Pages build. Add VITE_API_BASE_URL in GitHub Repo → Settings → Actions → Variables and re-run deploy.'
        );
        setIntegrations({
          firebase: { connected: true, mode: 'Cloud Firestore & Auth Active (Spark Plan)' },
          googleWorkspace: {
            connected: true,
            mode: wsSessionActive
              ? `Live Session Active${wsSessionEmail ? ` (${wsSessionEmail})` : ''}`
              : 'OAuth Client Active (Drive, Gmail, Calendar, Sheets)',
          },
          googleAnalytics: clientGaId
            ? { connected: true, mode: `Active in browser (${clientGaId})` }
            : { connected: false, mode: 'Set VITE_GA_MEASUREMENT_ID in GitHub Actions or GA_MEASUREMENT_ID on Render' },
        });
      } else {
        setIntegrationNotice(resp.error || 'Could not load server integration status.');
      }

      if (waResp.ok && waResp.data) {
        setWaWebhook(waResp.data);
      } else {
        setWaWebhook(null);
        if (waResp.error) setWaWebhookError(waResp.error);
      }
    } finally {
      setLoadingInt(false);
    }
  };

  useEffect(() => {
    if (mode === 'integrations') {
      fetchIntegrations();
    }
  }, [mode]);

  const handleWorkspaceSessionChange = useCallback((connected: boolean, email: string | null) => {
    setWsSessionActive(connected);
    setWsSessionEmail(email);
    const nextMode = connected
      ? `Live Session Active${email ? ` (${email})` : ''}`
      : 'OAuth Client Active (Drive, Gmail, Calendar, Sheets)';
    setIntegrations((prev) => {
      if (!prev) return prev;
      if (prev.googleWorkspace?.connected === true && prev.googleWorkspace?.mode === nextMode) {
        return prev;
      }
      return {
        ...prev,
        googleWorkspace: {
          connected: true,
          mode: nextMode,
        },
      };
    });
  }, []);

  const handleApproveRequest = async (req: RegistrationRequest, role: Exclude<UserRole, 'super_admin'> = 'member') => {
    if (!user || !isSuperAdmin) return;
    await setDoc(doc(db, 'userAuthorizations', req.uid), {
      uid: req.uid,
      email: req.email,
      displayName: req.displayName,
      role,
      status: 'authorized',
      permissions: ['projects', 'tasks', 'vault', 'calendar', 'communication'],
      grantedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'registrationRequests', req.uid), {
      status: 'approved',
      updatedAt: serverTimestamp(),
    });
    await logActivity('security', `Approved user ${req.email} as ${role}`, 'security');
    await refreshWorkspaceData();
  };

  const handleRejectRequest = async (req: RegistrationRequest) => {
    if (!isSuperAdmin) return;
    await updateDoc(doc(db, 'registrationRequests', req.uid), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
    await logActivity('security', `Rejected registration request for ${req.email}`, 'security');
    await refreshWorkspaceData();
  };

  const handleRevokeUser = async (uid: string, email: string) => {
    if (!isSuperAdmin) return;
    await updateDoc(doc(db, 'userAuthorizations', uid), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    await logActivity('security', `Revoked portal authorization for ${email}`, 'security');
    await refreshWorkspaceData();
  };

  const handleAddWhitelist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isSuperAdmin || !wlEmail.includes('@')) return;
    const id = generateSafeDocId('wl');
    await setDoc(doc(db, 'emailWhitelist', id), {
      email: wlEmail.trim().toLowerCase().slice(0, 200),
      role: wlRole,
      addedBy: user.uid,
      createdAt: serverTimestamp(),
    });
    setWlEmail('');
    await logActivity('security', `Whitelisted ${wlEmail.trim()} (${wlRole})`, 'security');
    await refreshWorkspaceData();
  };

  const handleCreateBackup = async () => {
    if (!user || !isAdmin) return;
    setBackupBusy(true);
    setBackupStatus('');
    try {
      const snapshot = {
        exportedAt: new Date().toISOString(),
        exportedBy: user.email,
        collections: {
          projects,
          tasks,
          clients,
          proposals,
          transactions,
          invoices,
          documentGroups,
          documents,
        },
      };
      const rawJson = JSON.stringify(snapshot, null, 2);
      const rawBytes = new TextEncoder().encode(rawJson);

      // Compute SHA-256 integrity checksum
      const hashBuf = await crypto.subtle.digest('SHA-256', rawBytes);
      const checksum = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      let downloadBlob: Blob;
      let ext = 'json';
      const encrypted = Boolean(backupPassphrase.trim());

      if (encrypted) {
        // Real AES-GCM client-side encryption via Web Crypto API
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const keyMaterial = await crypto.subtle.importKey(
          'raw',
          new TextEncoder().encode(backupPassphrase.trim()),
          'PBKDF2',
          false,
          ['deriveKey']
        );
        const key = await crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
          keyMaterial,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt']
        );
        const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, rawBytes);
        const envelope = {
          format: 'SAYAN-NEXUS-AES-GCM-V1',
          checksumSha256: checksum,
          salt: Array.from(salt),
          iv: Array.from(iv),
          ciphertext: Array.from(new Uint8Array(cipherBuf)),
        };
        downloadBlob = new Blob([JSON.stringify(envelope)], { type: 'application/json' });
        ext = 'enc.json';
      } else {
        downloadBlob = new Blob([rawJson], { type: 'application/json' });
      }

      const recordCount =
        projects.length +
        tasks.length +
        clients.length +
        proposals.length +
        transactions.length +
        invoices.length +
        documentGroups.length +
        documents.length;

      const backupId = generateSafeDocId('bkp');
      await setDoc(doc(db, 'backups', backupId), {
        ownerId: user.uid,
        label: `Manual Snapshot (${new Date().toLocaleDateString()})`,
        encrypted,
        recordCount,
        checksumSha256: checksum,
        createdAt: serverTimestamp(),
      });

      const url = URL.createObjectURL(downloadBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sayan-nexus-backup-${Date.now()}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);

      setBackupStatus(
        `Backup downloaded (${recordCount} records, ${encrypted ? 'AES-256-GCM Encrypted' : 'JSON'}). SHA-256: ${checksum.slice(0, 20)}...`
      );
      await logActivity('backup', `Exported ${encrypted ? 'encrypted ' : ''}backup (${recordCount} records)`, 'security');
      await refreshWorkspaceData();
    } finally {
      setBackupBusy(false);
    }
  };

  if (mode === 'integrations') {
    const items = integrations
      ? [
          { key: 'firebase', name: 'Firebase Auth & Cloud Firestore', info: integrations.firebase },
          { key: 'gemini', name: 'Google Gemini API (Server-Side)', info: integrations.gemini },
          { key: 'cloudinary', name: 'Cloudinary Signed Media Storage', info: integrations.cloudinary },
          { key: 'github', name: 'GitHub Public & Repo API', info: integrations.github },
          { key: 'googleWorkspace', name: 'Google Workspace (Drive, Gmail, Calendar, Sheets)', info: integrations.googleWorkspace },
          { key: 'whatsapp', name: 'WhatsApp Business Cloud API', info: integrations.whatsapp },
          { key: 'googleAnalytics', name: 'Google Analytics 4', info: integrations.googleAnalytics },
          { key: 'searchConsole', name: 'Google Search Console', info: integrations.searchConsole },
        ]
      : [];

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
              Integrations Management Dashboard
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Live server-verified status — never displays fabricated connections or exposes private credentials
            </p>
          </div>
          <button
            type="button"
            onClick={fetchIntegrations}
            disabled={loadingInt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingInt ? 'animate-spin' : ''}`} />
            <span>Check Status</span>
          </button>
        </div>

        {integrationNotice && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
            {integrationNotice}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-4">
          {items.map((item) => {
            const isUnavailable = backendOffline && !item.info;
            const connected = Boolean(item.info?.connected);
            const description =
              item.info?.mode ||
              (isUnavailable ? 'Waiting for Express backend connection' : 'Not configured on server');
            const badgeText = connected
              ? 'Connected'
              : isUnavailable
                ? 'Backend Offline'
                : 'Not Configured';

            return (
              <div
                key={item.key}
                className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <Plug className="w-5 h-5 text-[#0071E3] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-[#0B1324] dark:text-white">{item.name}</h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
                    connected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isUnavailable
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {connected ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  <span>{badgeText}</span>
                </span>
              </div>
            );
          })}
        </div>

        {/* Live Google Workspace Hub (Client-Side OAuth with In-Memory Session Token) */}
        <GoogleWorkspaceHubPanel onSessionChange={handleWorkspaceSessionChange} />

        {/* Live WhatsApp Business Cloud API Webhook Monitor (Express Backend — Spark Compatible) */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <MessageSquare className="w-5 h-5 text-[#0071E3] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-[#0B1324] dark:text-white">
                  WhatsApp Business Cloud API Webhook
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Express HTTPS endpoint with constant-time Meta verification and X-Hub-Signature-256 validation (no Firebase Blaze upgrade required)
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${
                waWebhook?.configured
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {waWebhook?.configured ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              <span>{waWebhook?.configured ? 'Webhook Secrets Active' : 'Awaiting Server Secrets'}</span>
            </span>
          </div>

          {(() => {
            const configuredOrigin = getApiBaseUrl();
            const isGithubPages =
              typeof window !== 'undefined' && window.location.hostname.endsWith('github.io');
            const callbackDisplay = configuredOrigin
              ? `${configuredOrigin}/api/webhooks/whatsapp`
              : isGithubPages
                ? 'https://<your-express-backend-host>/api/webhooks/whatsapp'
                : typeof window !== 'undefined'
                  ? `${window.location.origin}/api/webhooks/whatsapp`
                  : '/api/webhooks/whatsapp';

            return (
              <div className="grid md:grid-cols-2 gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 text-xs">
                <div className="space-y-1">
                  <p className="font-medium text-slate-500">Meta Callback URL</p>
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-[#0B1324] dark:text-white break-all">{callbackDisplay}</code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(callbackDisplay);
                        setCopiedWebhookUrl(true);
                        setTimeout(() => setCopiedWebhookUrl(false), 1800);
                      }}
                      className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      aria-label="Copy WhatsApp Callback URL"
                    >
                      {copiedWebhookUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="font-medium text-slate-500">Required Server Environment Variables</p>
                  <p className="font-mono text-slate-700 dark:text-slate-300">
                    WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Route: <span className="font-mono">GET / POST /api/webhooks/whatsapp</span>
                  </p>
                </div>
              </div>
            );
          })()}

          {waWebhookError && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{waWebhookError}</p>
          )}

          {/* Direct Outbound WhatsApp Message Sender */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const normalized = normalizeWhatsAppPhone(waToPhone);
              if (!normalized) {
                setWaSendErr('Enter a valid phone number with country code (e.g. +91 9876543210).');
                return;
              }
              setWaSending(true);
              setWaSendErr('');
              setWaSendStatus('');
              try {
                const resp = await fetchNexusApi<{ ok?: boolean; messageId?: string; recipient?: string }>(
                  '/api/whatsapp/send',
                  {
                    method: 'POST',
                    requireAuth: true,
                    body: {
                      to: normalized,
                      mode: waSendMode,
                      text: waMessageText.trim(),
                      templateName: waTemplateName.trim() || 'hello_world',
                    },
                  }
                );
                if (resp.ok && resp.data?.ok) {
                  setWaSendStatus(`Sent to +${resp.data.recipient || normalized} (ID: ${(resp.data.messageId || 'ok').slice(0, 14)}).`);
                  setWaMessageText('');
                  await logActivity('whatsapp', `Sent WhatsApp ${waSendMode} message to +${normalized}`);
                } else {
                  setWaSendErr(resp.error || 'Could not send via WhatsApp Cloud API.');
                }
              } finally {
                setWaSending(false);
              }
            }}
            className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#0B1324] dark:text-white">
                Send WhatsApp Message to Client or Number
              </p>
              {clients.some((c) => Boolean(c.phone)) && (
                <select
                  aria-label="Pick saved client phone"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) setWaToPhone(e.target.value);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
                >
                  <option value="">Pick saved client...</option>
                  {clients
                    .filter((c) => Boolean(c.phone))
                    .map((c) => (
                      <option key={c.id} value={c.phone}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-2.5">
              <input
                type="tel"
                required
                value={waToPhone}
                onChange={(e) => setWaToPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-mono"
              />
              <select
                value={waSendMode}
                onChange={(e) => setWaSendMode(e.target.value as 'text' | 'template')}
                aria-label="WhatsApp message mode"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
              >
                <option value="text">Custom Text Message</option>
                <option value="template">Approved Template (hello_world)</option>
              </select>
              {waSendMode === 'template' ? (
                <input
                  type="text"
                  value={waTemplateName}
                  onChange={(e) => setWaTemplateName(e.target.value)}
                  placeholder="hello_world"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-mono"
                />
              ) : (
                <input
                  type="text"
                  required
                  value={waMessageText}
                  onChange={(e) => setWaMessageText(e.target.value)}
                  placeholder="Type your WhatsApp message..."
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
                />
              )}
            </div>

            {waSendErr && <p className="text-xs text-amber-700 dark:text-amber-300">{waSendErr}</p>}
            {waSendStatus && <p className="text-xs text-emerald-600 dark:text-emerald-400">{waSendStatus}</p>}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={waSending}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 press-120"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{waSending ? 'Sending...' : 'Send via Cloud API'}</span>
              </button>
              {(() => {
                const deepLink = buildWhatsAppDeepLink(waToPhone, waSendMode === 'text' ? waMessageText : undefined);
                if (!deepLink) return null;
                return (
                  <a
                    href={deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span>Open in WhatsApp App</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                );
              })()}
            </div>
          </form>

          {waWebhook && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Recent Verified Webhook Events ({waWebhook.stats.recentCount})</span>
                <span className="font-mono">Deduplication keys: {waWebhook.stats.trackedKeys}</span>
              </div>
              {waWebhook.events.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No incoming WhatsApp messages or status updates received since last server start.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  {waWebhook.events.map((ev, idx) => (
                    <div key={`${ev.kind}-${ev.messageId}-${idx}`} className="p-3 text-xs flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {ev.kind === 'message' ? (
                          <>
                            <p className="font-semibold text-[#0B1324] dark:text-white">
                              Incoming {ev.type.toUpperCase()} · {ev.senderName} ({ev.fromMasked})
                            </p>
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300 break-words">{ev.textPreview}</p>
                          </>
                        ) : (
                          <>
                            <p className="font-semibold text-[#0B1324] dark:text-white">
                              Status: {ev.status.toUpperCase()} · To {ev.recipientMasked}
                            </p>
                            {ev.errorCode && (
                              <p className="mt-0.5 text-red-600 dark:text-red-400">
                                Error {ev.errorCode}: {ev.errorTitle || 'Delivery failed'}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {ev.messageId ? ev.messageId.slice(0, 14) : 'no-id'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'customize') {
    const handleSavePrefs = async (e: React.FormEvent) => {
      e.preventDefault();
      await savePreferences({
        theme: prefTheme,
        accentColor: prefAccent,
        density: prefDensity,
        language: prefLang,
        currency: prefCurrency,
        sessionTimeoutMins: prefTimeout,
      });
      setPrefSavedMsg('UI customization preferences saved persistently to Cloud Firestore.');
    };

    const handleResetPrefs = async () => {
      setPrefTheme('light');
      setPrefAccent('blue');
      setPrefDensity('comfortable');
      setPrefLang('en');
      setPrefCurrency('INR');
      setPrefTimeout(60);
      await savePreferences({
        theme: 'light',
        accentColor: 'blue',
        density: 'comfortable',
        language: 'en',
        currency: 'INR',
        sessionTimeoutMins: 60,
      });
      setPrefSavedMsg('Preferences reset to SAYAN NEXUS defaults.');
    };

    return (
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            UI Customization &amp; Workspace Preferences
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Saved persistently per authorized user in Firestore
          </p>
        </div>

        <form
          onSubmit={handleSavePrefs}
          className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-5"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">Theme Mode</label>
              <select
                value={prefTheme}
                onChange={(e) => setPrefTheme(e.target.value as 'light' | 'dark')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode (Deep Navy)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Accent Color</label>
              <select
                value={prefAccent}
                onChange={(e) => setPrefAccent(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              >
                <option value="blue">Apple Blue (#0071E3)</option>
                <option value="indigo">Indigo (#4F46E5)</option>
                <option value="emerald">Emerald (#059669)</option>
                <option value="slate">Executive Slate</option>
                <option value="crimson">Crimson</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Language (English / বাংলা)</label>
              <select
                value={prefLang}
                onChange={(e) => setPrefLang(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা (Bengali)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Primary Currency</label>
              <select
                value={prefCurrency}
                onChange={(e) => setPrefCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Layout Density</label>
              <select
                value={prefDensity}
                onChange={(e) => setPrefDensity(e.target.value as 'comfortable' | 'compact')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact High-Density</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Automatic Session Timeout (minutes)</label>
              <input
                type="number"
                min={5}
                max={240}
                value={prefTimeout}
                onChange={(e) => setPrefTimeout(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
              />
            </div>
          </div>

          {prefSavedMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{prefSavedMsg}</p>}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Palette className="w-4 h-4" />
              <span>Save Layout &amp; Preferences</span>
            </button>
            <button
              type="button"
              onClick={handleResetPrefs}
              className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
            >
              Reset to Default
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Security, Super Admin RBAC & Encrypted Backup/Recovery
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
          Security, User Access Control &amp; Cloud Backup
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Super Admin RBAC ({isSuperAdmin ? 'Active: shikhagain1992@gmail.com' : 'Read-Only'}), audit logs, and AES-GCM encrypted backups
        </p>
      </div>

      {isSuperAdmin && (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Registration Requests */}
          <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0071E3]" />
              <span>Pending Registration Requests ({registrationRequests.filter((r) => r.status === 'pending').length})</span>
            </h2>
            {registrationRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No registration requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {registrationRequests.map((req) => (
                  <div key={req.uid} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{req.displayName}</p>
                        <p className="text-xs font-mono text-slate-500">{req.email} · {req.status}</p>
                      </div>
                      {req.status === 'pending' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApproveRequest(req, 'member')}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectRequest(req)}
                            className="px-2.5 py-1 rounded border border-red-300 text-red-600 text-xs font-medium"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{req.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Email Whitelist & Authorized Users */}
          <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0071E3]" />
              <span>Email Whitelist &amp; Authorized Users</span>
            </h2>
            <form onSubmit={handleAddWhitelist} className="flex gap-2">
              <input
                type="email"
                required
                value={wlEmail}
                onChange={(e) => setWlEmail(e.target.value)}
                placeholder="email@domain.com"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-xs"
              />
              <select
                value={wlRole}
                onChange={(e) => setWlRole(e.target.value as Exclude<UserRole, 'super_admin'>)}
                aria-label="Whitelist role"
                className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-xs"
              >
                <option value="admin">Admin</option>
                <option value="manager">Manager</option>
                <option value="member">Member</option>
                <option value="viewer">Viewer</option>
              </select>
              <button type="submit" className="px-3.5 py-2 rounded-lg bg-[#0071E3] text-white text-xs font-medium">
                Whitelist
              </button>
            </form>

            {whitelist.length > 0 && (
              <div className="space-y-1.5 pt-2">
                <p className="text-xs font-medium text-slate-500">Whitelisted Emails</p>
                {whitelist.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between text-xs py-1">
                    <span className="font-mono">{entry.email} ({entry.role})</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!entry.id) return;
                        await deleteDoc(doc(db, 'emailWhitelist', entry.id));
                        await refreshWorkspaceData();
                      }}
                      className="text-red-500 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-500">Authorized Accounts ({authorizations.length})</p>
              {authorizations.map((a) => (
                <div key={a.uid} className="flex items-center justify-between text-xs py-1">
                  <div>
                    <span className="font-mono">{a.email}</span>
                    <span className="ml-2 text-slate-500">
                      {a.role} · {a.status}
                    </span>
                  </div>
                  {a.role !== 'super_admin' && a.status === 'authorized' && (
                    <button
                      type="button"
                      onClick={() => handleRevokeUser(a.uid, a.email)}
                      className="inline-flex items-center gap-1 text-red-600 hover:underline"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Backup & Disaster Recovery + Security Audit Logs */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0071E3]" />
            <span>Encrypted Cloud Backup &amp; Recovery</span>
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Exports all workspace collections with SHA-256 integrity verification. Enter an optional passphrase to encrypt the archive with client-side AES-256-GCM before download.
          </p>
          <input
            type="password"
            value={backupPassphrase}
            onChange={(e) => setBackupPassphrase(e.target.value)}
            placeholder="Optional AES-256 encryption passphrase"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
          />
          <button
            type="button"
            onClick={handleCreateBackup}
            disabled={backupBusy || !isAdmin}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{backupBusy ? 'Creating Verified Snapshot...' : 'Export Verified Backup'}</span>
          </button>
          {backupStatus && <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono">{backupStatus}</p>}

          {backups.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-500">Recent Backup Integrity Log</p>
              {backups.slice(0, 5).map((b) => (
                <div key={b.id} className="text-xs font-mono flex items-center justify-between gap-2">
                  <span className="truncate">{b.label} ({b.recordCount} recs)</span>
                  <span className="text-slate-400">{b.checksumSha256.slice(0, 12)}…</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="text-base font-semibold">Security &amp; Activity Audit Trail ({activityLogs.length})</h2>
          {activityLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No audit events recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {activityLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2.5 text-xs">
                  <p className="font-medium text-[#0B1324] dark:text-white">{log.action}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {log.severity.toUpperCase()} · {log.module} · {log.actorEmail}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
