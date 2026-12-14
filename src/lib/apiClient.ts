import { auth } from './firebase';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim();

/**
 * Returns the normalized backend API origin (empty string for same-origin Express in dev/full-stack,
 * or the configured HTTPS backend URL when the static frontend is deployed on GitHub Pages).
 */
export function getApiBaseUrl(): string {
  return RAW_API_BASE.replace(/\/+$/, '');
}

/**
 * Resolves a backend API path against VITE_API_BASE_URL when configured, or same-origin /api/*.
 */
export function resolveApiUrl(apiPath: string): string {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

/**
 * Resolves a public static asset path cleanly under both root (/) and GitHub Pages subpath (/sayan-nexus/).
 */
export function resolvePublicAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${cleanRel}`;
}

/**
 * Builds request headers for Express backend calls, attaching the signed-in Firebase ID token
 * via X-Nexus-Auth so Google Cloud Run / AI Studio proxies do not intercept Authorization headers.
 */
export async function buildApiHeaders(includeJsonContentType = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const token = await currentUser.getIdToken();
      if (token) {
        headers['X-Nexus-Auth'] = `Bearer ${token}`;
      }
    } catch {
      // Proceed without token; protected server endpoints will respond with 401
    }
  }
  return headers;
}

/**
 * Calls a SAYAN NEXUS Express API endpoint safely, distinguishing between static-host 404 HTML
 * (e.g., GitHub Pages without VITE_API_BASE_URL configured) and genuine JSON API responses.
 */
export async function fetchNexusApi<T = Record<string, unknown>>(
  apiPath: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
  } = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string; backendUnavailable?: boolean }> {
  const method = options.method ?? 'GET';
  const headers = await buildApiHeaders(options.body !== undefined);

  if (options.requireAuth && !headers['X-Nexus-Auth']) {
    return {
      ok: false,
      status: 401,
      data: null,
      error: 'Sign in with a verified portal account to use backend services.',
    };
  }

  const targetUrl = resolveApiUrl(apiPath);
  const isRemoteBackend = Boolean(getApiBaseUrl());
  const maxAttempts = isRemoteBackend ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(targetUrl, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (attempt < maxAttempts && (res.status === 502 || res.status === 503 || res.status === 504)) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }
        return {
          ok: false,
          status: res.status,
          data: null,
          backendUnavailable: true,
          error:
            'Backend API is not connected on this static deployment. Set VITE_API_BASE_URL to your deployed SAYAN NEXUS Express server.',
        };
      }

      const data = (await res.json()) as T & { error?: string };
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          data,
          error: data?.error || `Request failed with HTTP ${res.status}.`,
        };
      }

      return { ok: true, status: res.status, data };
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      return {
        ok: false,
        status: 0,
        data: null,
        backendUnavailable: true,
        error: 'Unable to reach the SAYAN NEXUS backend server.',
      };
    }
  }

  return {
    ok: false,
    status: 0,
    data: null,
    backendUnavailable: true,
    error: 'Unable to reach the SAYAN NEXUS backend server.',
  };
}
