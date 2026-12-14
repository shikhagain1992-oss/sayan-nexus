import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, User } from 'firebase/auth';
import { auth } from './firebase';

/**
 * Provisioned Google Workspace OAuth scopes (least-privilege read-only access
 * across Drive metadata, Gmail, Calendar events, and Google Sheets).
 */
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}
workspaceProvider.setCustomParameters({ prompt: 'consent' });

// Strict in-memory token cache (never persisted in localStorage or sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let cachedWorkspaceEmail: string | null = null;
let isConnectingWorkspace = false;

type WorkspaceAuthListener = (connected: boolean, email: string | null) => void;
const listeners = new Set<WorkspaceAuthListener>();

function notifyListeners() {
  const active = Boolean(cachedWorkspaceAccessToken);
  for (const fn of listeners) {
    fn(active, cachedWorkspaceEmail);
  }
}

// Automatically clear in-memory Workspace token when user signs out of Firebase Auth
onAuthStateChanged(auth, (user: User | null) => {
  if (!user && !isConnectingWorkspace) {
    cachedWorkspaceAccessToken = null;
    cachedWorkspaceEmail = null;
    notifyListeners();
  }
});

export function subscribeWorkspaceAuth(listener: WorkspaceAuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function getWorkspaceEmail(): string | null {
  return cachedWorkspaceEmail;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  cachedWorkspaceEmail = null;
  notifyListeners();
}

/**
 * Prompts the user with Google Sign-In to grant permission for the provisioned
 * Google Workspace scopes and caches the OAuth access token in memory only.
 */
export async function connectGoogleWorkspace(): Promise<{ email: string | null; accessToken: string }> {
  isConnectingWorkspace = true;
  try {
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return a Workspace access token. Please try signing in again.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    cachedWorkspaceEmail = result.user.email;
    notifyListeners();
    return { email: result.user.email, accessToken: credential.accessToken };
  } finally {
    isConnectingWorkspace = false;
  }
}

async function fetchGoogleApi<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 401) {
    clearWorkspaceAccessToken();
    throw new Error('Google Workspace session expired. Please sign in with Google again.');
  }
  if (!res.ok) {
    let detail = `Google API error (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      if (errBody?.error?.message) detail = errBody.error.message;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GmailMessageSummary {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  location?: string;
  htmlLink?: string;
}

export interface SheetPreviewData {
  spreadsheetId: string;
  title: string;
  sheetTabName: string;
  rows: string[][];
}

export async function fetchDriveFiles(accessToken: string, onlySpreadsheets = false): Promise<DriveFileSummary[]> {
  const q = onlySpreadsheets
    ? "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
    : 'trashed=false';
  const params = new URLSearchParams({
    pageSize: '8',
    orderBy: 'modifiedTime desc',
    q,
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
  });
  const data = await fetchGoogleApi<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return Array.isArray(data.files) ? data.files : [];
}

export async function fetchRecentGmailMessages(accessToken: string): Promise<GmailMessageSummary[]> {
  const list = await fetchGoogleApi<{ messages?: { id: string }[] }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=6',
    accessToken
  );
  const ids = (list.messages || []).slice(0, 6).map((m) => m.id);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map((id) =>
      fetchGoogleApi<{
        id: string;
        snippet?: string;
        payload?: { headers?: { name: string; value: string }[] };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      )
    )
  );

  return details.map((msg) => {
    const headers = msg.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
    return {
      id: msg.id,
      subject: getHeader('Subject') || '(No subject)',
      from: getHeader('From') || 'Unknown sender',
      date: getHeader('Date') || '',
      snippet: msg.snippet || '',
    };
  });
}

export async function fetchUpcomingCalendarEvents(accessToken: string): Promise<CalendarEventSummary[]> {
  const params = new URLSearchParams({
    maxResults: '6',
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin: new Date().toISOString(),
  });
  const data = await fetchGoogleApi<{
    items?: {
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
    }[];
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    accessToken
  );
  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    location: ev.location,
    htmlLink: ev.htmlLink,
  }));
}

/**
 * Fetches spreadsheet metadata first to discover real sheet tab names (never hardcodes "Sheet1"),
 * then reads a clean preview slice (A1:F8) of the first tab.
 */
export async function fetchSpreadsheetPreview(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetPreviewData> {
  const cleanId = spreadsheetId.trim();
  if (!/^[a-zA-Z0-9-_]{10,120}$/.test(cleanId)) {
    throw new Error('Invalid Google Spreadsheet ID.');
  }
  const meta = await fetchGoogleApi<{
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=properties.title,sheets.properties.title`,
    accessToken
  );

  const title = meta.properties?.title || 'Untitled Spreadsheet';
  const firstTab = meta.sheets?.[0]?.properties?.title;
  if (!firstTab) {
    return { spreadsheetId: cleanId, title, sheetTabName: 'Empty', rows: [] };
  }

  const escapedTab = firstTab.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTab}'!A1:F8`);
  const valuesResp = await fetchGoogleApi<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}`,
    accessToken
  );

  return {
    spreadsheetId: cleanId,
    title,
    sheetTabName: firstTab,
    rows: Array.isArray(valuesResp.values) ? valuesResp.values : [],
  };
}
