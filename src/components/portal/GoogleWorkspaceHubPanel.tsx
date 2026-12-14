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
  subscribeWorkspaceAuth,
  type CalendarEventSummary,
  type DriveFileSummary,
  type GmailMessageSummary,
  type SheetPreviewData,
} from '../../lib/googleWorkspace';
import { sanitizeExternalUrl } from '../../utils/nexusLogic';

type WorkspaceTab = 'drive' | 'gmail' | 'calendar' | 'sheets';

interface GoogleWorkspaceHubPanelProps {
  onSessionChange?: (connected: boolean, email: string | null) => void;
}

export function GoogleWorkspaceHubPanel({ onSessionChange }: GoogleWorkspaceHubPanelProps) {
  const [wsConnected, setWsConnected] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));
  const [wsEmail, setWsEmail] = useState<string | null>(() => getWorkspaceEmail());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('drive');
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [sheetFiles, setSheetFiles] = useState<DriveFileSummary[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<SheetPreviewData | null>(null);

  const onSessionChangeRef = useRef(onSessionChange);
  onSessionChangeRef.current = onSessionChange;

  useEffect(() => {
    return subscribeWorkspaceAuth((connected, email) => {
      setWsConnected(connected);
      setWsEmail(email);
      onSessionChangeRef.current?.(connected, email);
    });
  }, []);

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

  const handleGoogleSignIn = async () => {
    setConnecting(true);
    setError('');
    try {
      const { accessToken } = await connectGoogleWorkspace();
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

  const handleDisconnect = () => {
    clearWorkspaceAccessToken();
    setDriveFiles([]);
    setGmailMessages([]);
    setCalendarEvents([]);
    setSheetFiles([]);
    setSelectedSheet(null);
    setError('');
  };

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <FolderOpen className="w-5 h-5 text-[#0071E3] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-[#0B1324] dark:text-white">
              Google Workspace Live Hub (Drive · Gmail · Calendar · Sheets)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Read-only client-side Google Workspace access with in-memory session tokens
            </p>
          </div>
        </div>

        {wsConnected ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{wsEmail ? `Signed in as ${wsEmail}` : 'Workspace Session Active'}</span>
            </span>
            <button
              type="button"
              onClick={() => loadTabData(activeTab)}
              disabled={loading}
              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Refresh Google Workspace data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        ) : (
          /* Official Google Sign-In button style */
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={connecting}
            className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white text-[#1F1F1F] border border-[#747775] hover:bg-[#F8FAFD] shadow-xs text-xs font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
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
            <span>{connecting ? 'Connecting Google...' : 'Sign in with Google'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200">
          {error}
        </div>
      )}

      {!wsConnected ? (
        <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Click <strong>Sign in with Google</strong> above to grant read-only access for this session and browse your recent Google Drive files, Gmail inbox, upcoming Calendar events, and Google Sheets directly inside SAYAN NEXUS. Access tokens stay strictly in browser memory and clear automatically on sign-out.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 w-fit">
            {(
              [
                ['drive', 'Google Drive', FolderOpen],
                ['gmail', 'Gmail', Mail],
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
    </div>
  );
}
