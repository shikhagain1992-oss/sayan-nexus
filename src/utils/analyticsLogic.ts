/**
 * Pure, dependency-free Google Analytics 4 (GA4) validation & event sanitization utilities.
 * Shared cleanly between the Express backend, browser GA4 loader, and automated tests.
 */

const GA4_ID_PATTERN = /^G-[A-Z0-9]{6,15}$/;
const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * Validates and normalizes a GA4 Measurement ID (e.g. "G-ABC123DEF4").
 * Returns null if missing, placeholder, or invalid to prevent script injection.
 */
export function normalizeGaMeasurementId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed === 'G-XXXXXXXXXX' || trimmed === 'MY_GA_MEASUREMENT_ID') {
    return null;
  }
  return GA4_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * Resolves the first valid GA4 Measurement ID from ordered candidate sources.
 */
export function resolveGaMeasurementId(...candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    const valid = normalizeGaMeasurementId(candidate);
    if (valid) return valid;
  }
  return null;
}

/**
 * Sanitizes a GA4 custom event name to lowercase snake_case (<= 40 chars).
 */
export function sanitizeAnalyticsEventName(raw: string): string | null {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  if (!normalized || !EVENT_NAME_PATTERN.test(normalized)) return null;
  return normalized;
}

/**
 * Strips PII-like or non-primitive values from GA4 event parameters.
 */
export function sanitizeAnalyticsParams(
  params?: Record<string, unknown>
): Record<string, string | number | boolean> {
  if (!params || typeof params !== 'object') return {};
  const clean: Record<string, string | number | boolean> = {};
  const entries = Object.entries(params).slice(0, 20);
  for (const [rawKey, val] of entries) {
    const key = rawKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .slice(0, 40);
    if (!key) continue;
    if (typeof val === 'string') {
      clean[key] = val.trim().slice(0, 120);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[key] = val;
    } else if (typeof val === 'boolean') {
      clean[key] = val;
    }
  }
  return clean;
}

/**
 * Builds a clean SPA virtual page path for GA4 page_view hits across portfolio anchors & portal sections.
 */
export function buildVirtualPagePath(
  view: 'portfolio' | 'portal_login' | 'portal',
  subTarget?: string
): string {
  const cleanSub = (subTarget || '')
    .trim()
    .toLowerCase()
    .replace(/^#\/?/, '')
    .replace(/[^a-z0-9_-]/g, '');

  if (view === 'portal_login') return '/portal/login';
  if (view === 'portal') return cleanSub ? `/portal/${cleanSub}` : '/portal/overview';
  return cleanSub && cleanSub !== 'home' ? `/#${cleanSub}` : '/';
}
