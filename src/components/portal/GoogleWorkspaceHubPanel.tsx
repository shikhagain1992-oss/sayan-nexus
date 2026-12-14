import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FolderOpen,
  Mail,
  Calendar,
  Table2,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  LogOut,
  Send,
  Trash2,
  X,
  Link2,
} from 'lucide-react';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  fetchDriveFiles,
  fetchRecentGmailMessages,
  fetchSpreadsheetPreview,
  fetchUpcomingCalendarEvents,
  getWorkspaceAccessToken,
  getWorkspaceEmail,
  sendGmailMessage,
  subscribeWorkspaceAuth,
  type CalendarEventSummary,
  type DriveFileSummary,
  type GmailMessageSummary,
  type SheetPreviewData,
} from '../../lib/googleWorkspace';
import { useNexus } from '../../context/NexusContext';
import { sanitizeExternalUrl } from '../../utils/nexusLogic';

type WorkspaceTab = 'drive' | 'gmail' | 'calendar' | 'sheets';

interface GoogleWorkspaceHubPanelProps {
  onSessionChange?: (connected: boolean, email: string | null) => void;
}

export function GoogleWorkspaceHubPanel({ onSessionChange }: GoogleWorkspaceHubPanelProps) {
  const { linkedWorkspaceEmail, savePreferences, clients, logActivity } = useNexus();

  const [wsConnected, setWsConnected] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));
  const [wsEmail, setWsEmail] = useState<string | null>(() => getWorkspaceEmail());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('gmail');
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [sheetFiles, setSheetFiles] = useState<DriveFileSummary[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<SheetPreviewData | null>(null);

  // Gmail Compose & Send state (with mandatory explicit confirmation dialog before sending!)
  const [composeOpen, setComposeOpen] = useState(false);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingMail, setSendingMail] = useState(false);

  // Confirm permanently removing saved Google account link
  const [confirmRemoveLink, setConfirmRemoveLink] = useState(false);

  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useEffect(() => {
    return subscribeWorkspaceAuth((connected, email) => {
      setWsConnected(connected);
      setWsEmail(email);
      onSessionChangeRef.current?.(connected, email);
    });
  }, []);

  // Automatically persist the connected Google Workspace email in Firestore preferences
  useEffect(() => {
    if (wsConnected && wsEmail && wsEmail !== linkedWorkspaceEmail) {
      savePreferences({ linkedWorkspaceEmail: wsEmail }).catch(() => {
        // Non-blocking preference save
      });
    }
  }, [wsConnected, wsEmail, linkedWorkspaceEmail, savePreferences]);

  const loadTabData = useCallback(async (tab: WorkspaceTab, explicitToken?: string) => {
    const token = explicitToken || getWorkspaceAccessToken();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      if (tab === 'drive') {
        const files = await fetchDriveFiles(token, false);
        setDriveFiles(files);
      } else if (tab === 'gmail') {
        const msgs = await fetchRecentGmailMessages(token);
        setGmailMessages(msgs);
      } else if (tab === 'calendar') {
        const events = await fetchUpcomingCalendarEvents(token);
        setCalendarEvents(events);
      } else if (tab === 'sheets') {
        const sheets = await fetchDriveFiles(token, true);
        setSheetFiles(sheets);
        if (sheets.length > 0) {
          const preview = await fetchSpreadsheetPreview(token, sheets[0].id);
          setSelectedSheet(preview);
        } else {
          setSelectedSheet(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Google Workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (wsConnected) {
      loadTabData(activeTab);
    }
  }, [wsConnected, activeTab, loadTabData]);

  const handleGoogleSignIn = async (forceNewConsent = false) => {
    setConnecting(true);
    setError('');
    setNotice('');
    try {
      const { email, accessToken } = await connectGoogleWorkspace({
        loginHint: !forceNewConsent && linkedWorkspaceEmail ? linkedWorkspaceEmail : undefined,
        forceConsent: forceNewConsent || !linkedWorkspaceEmail,
      });
      if (email && email !== linkedWorkspaceEmail) {
        await savePreferences({ linkedWorkspaceEmail: email });
      }
      await loadTabData(activeTab, accessToken);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow popups and try again.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleInspectSheet = async (spreadsheetId: string) => {
    const token = getWorkspaceAccessToken();
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const preview = await fetchSpreadsheetPreview(token, spreadsheetId);
      setSelectedSheet(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read spreadsheet.');
    } finally {
      setLoading(false);
    }
  };

  const handleLockSessionOnly = () => {
    clearWorkspaceAccessToken();
    setDriveFiles([]);
    setGmailMessages([]);
    setCalendarEvents([]);
    setSheetFiles([]);
    setSelectedSheet(null);
    setComposeOpen(false);
    setConfirmSendOpen(false);
    setError('');
  };

  const handleRemoveLinkedAccount = async () => {
    handleLockSessionOnly();
    await savePreferences({ linkedWorkspaceEmail: '' });
    setConfirmRemoveLink(false);
    setNotice('Linked Google Workspace account removed. You can link any Google account anytime.');
  };

  const handleRequestSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const toClean = mailTo.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toClean)) {
      setError('Please enter a valid recipient email address.');
      return;
    }
    if (!mailSubject.trim() || !mailBody.trim()) {
      setError('Please enter both a subject and a message body.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const handleConfirmedSendEmail = async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setConfirmSendOpen(false);
      setError('Your Google session expired. Click Reconnect to send this email.');
      return;
    }
    setSendingMail(true);
    setError('');
    try {
      await sendGmailMessage(token, {
        to: mailTo.trim(),
        subject: mailSubject.trim(),
        body: mailBody.trim(),
      });
      await logActivity('gmail', `Sent Gmail message to ${mailTo.trim()}: "${mailSubject.trim()}"`);
      setNotice(`Email sent to ${mailTo.trim()} via Gmail.`);
      setMailTo('');
      setMailSubject('');
      setMailBody('');
      setComposeOpen(false);
      setConfirmSendOpen(false);
      await loadTabData('gmail', token);
    } catch (err) {
      setConfirmSendOpen(false);
      const msg = err instanceof Error ? err.message : 'Failed to send email via Gmail.';
      if (msg.toLowerCase().includes('insufficient') || msg.toLowerCase().includes('scope') || msg.includes('403')) {
        setError(
          'Gmail send permission needs one-time approval. Click "Grant Send Permission" to refresh your Google approval.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setSendingMail(false);
    }
  };

  const activeAccountLabel = wsEmail || linkedWorkspaceEmail;

  return (
    <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <FolderOpen className="w-5 h-5 text-[#0071E3] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-[#0B1324] dark:text-white">
              Google Workspace Live Hub (Gmail Read &amp; Send · Drive · Calendar · Sheets)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {activeAccountLabel
                ? `Linked account: ${activeAccountLabel} · Stays saved until you remove it`
                : 'Link your Google account once to read and send Gmail, browse Drive, Calendar, and Sheets'}
            </p>
          </div>
        </div>

        {wsConnected ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{activeAccountLabel || 'Session Active'}</span>
            </span>
            <button
              type="button"
              onClick={() => loadTabData(activeTab)}
              disabled={loading}
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 press-120"
              aria-label="Refresh Google Workspace data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleLockSessionOnly}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap press-120"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Pause Session</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemoveLink(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap press-120"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {/* Official Google Sign-In button style */}
            <button
              type="button"
              onClick={() => handleGoogleSignIn(false)}
              disabled={connecting}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white text-[#1F1F1F] border border-[#747775] hover:bg-[#F8FAFD] shadow-xs text-xs font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 press-120"
            >
              <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {connecting
                  ? 'Connecting Google...'
                  : linkedWorkspaceEmail
                    ? `Resume ${linkedWorkspaceEmail.split('@')[0]}`
                    : 'Sign in with Google'}
              </span>
            </button>
            {linkedWorkspaceEmail && (
              <button
                type="button"
                onClick={() => setConfirmRemoveLink(true)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium press-120"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          {error.includes('Grant Send Permission') && (
            <button
              type="button"
              onClick={() => handleGoogleSignIn(true)}
              className="px-3 py-1 rounded-lg bg-[#0071E3] text-white font-medium"
            >
              Grant Send Permission
            </button>
          )}
        </div>
      )}

      {!wsConnected ? (
        <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
          {linkedWorkspaceEmail ? (
            <div className="flex items-center gap-2 text-[#0B1324] dark:text-white font-medium">
              <Link2 className="w-4 h-4 text-[#0071E3] shrink-0" />
              <span>
                Permanently linked Google account: <span className="font-mono">{linkedWorkspaceEmail}</span>
              </span>
            </div>
          ) : null}
          <p>
            {linkedWorkspaceEmail
              ? 'Your linked Google account stays saved in your profile. Next time you sign into SAYAN NEXUS using "Continue with Google", Gmail, Drive, Calendar, and Sheets unlock automatically. Tap Resume above to refresh this browser tab\'s secure in-memory session.'
              : 'Click Sign in with Google above to permanently link your Google account for reading & sending Gmail messages, browsing Drive, Calendar, and Sheets. Access tokens stay strictly in memory for security.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 w-fit">
              {(
                [
                  ['gmail', 'Gmail', Mail],
                  ['drive', 'Google Drive', FolderOpen],
                  ['calendar', 'Calendar', Calendar],
                  ['sheets', 'Google Sheets', Table2],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === id
                      ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1324] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {activeTab === 'gmail' && (
              <button
                type="button"
                onClick={() => setComposeOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0071E3] hover:bg-[#005BB5] text-white text-xs font-semibold press-120"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{composeOpen ? 'Hide Composer' : 'Compose & Send Email'}</span>
              </button>
            )}
          </div>

          {activeTab === 'gmail' && composeOpen && (
            <form
              onSubmit={handleRequestSendEmail}
              className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-[#E5E7EB] dark:border-[#1E293B] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#0B1324] dark:text-white">
                  Send Email from {activeAccountLabel || 'Connected Gmail'}
                </p>
                {clients.length > 0 && (
                  <select
                    aria-label="Fill client email"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) setMailTo(e.target.value);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
                  >
                    <option value="">Quick-pick client email...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.email}>
                        {c.name} ({c.email})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  required
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="Recipient email (To)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
                />
                <input
                  type="text"
                  required
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Email subject"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
                />
              </div>

              <textarea
                rows={4}
                required
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                placeholder="Write your email message..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] hover:bg-[#005BB5] text-white text-xs font-semibold press-120"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Review &amp; Send</span>
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-xs text-slate-500 py-4">Loading live Google Workspace data...</p>
          ) : activeTab === 'drive' ? (
            driveFiles.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No recent Drive files found.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {driveFiles.map((file) => {
                  const safeLink = sanitizeExternalUrl(file.webViewLink);
                  return (
                    <div key={file.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#0B1324] dark:text-white truncate">{file.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {file.mimeType.replace('application/vnd.google-apps.', 'Google ')}
                          {file.modifiedTime ? ` · ${new Date(file.modifiedTime).toLocaleDateString()}` : ''}
                        </p>
                      </div>
                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0071E3] dark:text-[#0A84FF] hover:underline shrink-0"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : activeTab === 'gmail' ? (
            gmailMessages.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No recent Gmail messages found.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {gmailMessages.map((msg) => (
                  <div key={msg.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-semibold text-[#0B1324] dark:text-white truncate">{msg.subject}</p>
                      <span className="text-[11px] text-slate-400 shrink-0">{msg.date.slice(0, 16)}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{msg.from}</p>
                    {msg.snippet && (
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-1">{msg.snippet}</p>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : activeTab === 'calendar' ? (
            calendarEvents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No upcoming Google Calendar events found.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {calendarEvents.map((ev) => {
                  const safeLink = sanitizeExternalUrl(ev.htmlLink);
                  return (
                    <div key={ev.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#0B1324] dark:text-white truncate">{ev.summary}</p>
                        <p className="text-[11px] text-slate-500">
                          {ev.start ? new Date(ev.start).toLocaleString() : 'Scheduled'}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </p>
                      </div>
                      {safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0071E3] dark:text-[#0A84FF] hover:underline shrink-0"
                        >
                          <span>View</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-3">
              {sheetFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No Google Sheets spreadsheets found in Drive.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {sheetFiles.slice(0, 5).map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() => handleInspectSheet(sh.id)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors truncate max-w-[220px] ${
                          selectedSheet?.spreadsheetId === sh.id
                            ? 'border-[#0071E3] bg-[#0071E3]/10 text-[#0071E3] dark:text-[#0A84FF]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {sh.name}
                      </button>
                    ))}
                  </div>

                  {selectedSheet && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                      <div className="px-3 py-2 bg-[#F8FAFC] dark:bg-[#060B18] border-b border-slate-200 dark:border-slate-800 text-xs font-medium flex items-center justify-between">
                        <span>{selectedSheet.title}</span>
                        <span className="text-slate-500">Tab: {selectedSheet.sheetTabName}</span>
                      </div>
                      {selectedSheet.rows.length === 0 ? (
                        <p className="p-3 text-xs text-slate-500">First tab is empty.</p>
                      ) : (
                        <table className="w-full text-left text-xs">
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {selectedSheet.rows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx === 0 ? 'font-semibold bg-slate-50/70 dark:bg-slate-900/40' : ''}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* MANDATORY CONFIRMATION MODAL BEFORE SENDING EMAIL VIA GMAIL */}
      {confirmSendOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-gmail-send-title"
          onClick={() => !sendingMail && setConfirmSendOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1E293B] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <h3 id="confirm-gmail-send-title" className="text-base font-bold text-neutral-900 dark:text-white">
              Confirm Sending Email via Gmail
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Please confirm you want to send this email from{' '}
              <span className="font-mono text-neutral-900 dark:text-white">{activeAccountLabel}</span>.
            </p>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-[#E5E7EB] dark:border-[#1E293B] text-xs space-y-1.5">
              <p>
                <span className="font-semibold">To:</span> {mailTo}
              </p>
              <p>
                <span className="font-semibold">Subject:</span> {mailSubject}
              </p>
              <p className="pt-1 border-t border-[#E5E7EB] dark:border-[#1E293B] whitespace-pre-wrap text-neutral-600 dark:text-neutral-300 max-h-40 overflow-y-auto">
                {mailBody}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={sendingMail}
                onClick={() => setConfirmSendOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingMail}
                onClick={handleConfirmedSendEmail}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] hover:bg-[#005BB5] text-white text-xs font-semibold disabled:opacity-50 press-120"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingMail ? 'Sending...' : 'Confirm & Send Email'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL FOR REMOVING SAVED GOOGLE LINK */}
      {confirmRemoveLink && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmRemoveLink(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1E293B] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-neutral-900 dark:text-white">
              Remove Linked Google Account?
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              This will unlink <span className="font-mono">{activeAccountLabel}</span> from your SAYAN NEXUS profile until you link a Google account again.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveLink(false)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRemoveLinkedAccount}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold press-120"
              >
                Remove Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
