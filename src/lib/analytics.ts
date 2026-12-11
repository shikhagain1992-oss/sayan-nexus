import firebaseConfig from '../../firebase-applet-config.json';
import { resolveApiUrl } from './apiClient';
import {
  normalizeGaMeasurementId,
  resolveGaMeasurementId,
  sanitizeAnalyticsEventName,
  sanitizeAnalyticsParams,
} from '../utils/analyticsLogic';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let activeMeasurementId: string | null = null;
let bootstrapPromise: Promise<string | null> | null = null;

/**
 * Returns the synchronously configured client GA4 Measurement ID (build-time env or firebase config).
 */
export function getConfiguredClientGaId(): string | null {
  return resolveGaMeasurementId(
    import.meta.env.VITE_GA_MEASUREMENT_ID,
    firebaseConfig.measurementId
  );
}

/**
 * Returns the currently active GA4 Measurement ID after bootstrap (or client config if already set).
 */
export function getActiveGaMeasurementId(): string | null {
  return activeMeasurementId ?? getConfiguredClientGaId();
}

/**
 * Idempotently injects Google Analytics 4 gtag.js into the document head for a validated G- ID.
 */
export function initGoogleAnalytics(rawMeasurementId: string | null | undefined): string | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const measurementId = normalizeGaMeasurementId(rawMeasurementId);
  if (!measurementId) return null;

  if (activeMeasurementId === measurementId && typeof window.gtag === 'function') {
    return measurementId;
  }

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }

  const scriptId = 'sayan-nexus-ga4-script';
  if (!document.getElementById(scriptId)) {
    const script = document.createElement('script');
    script.id = scriptId;
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.appendChild(script);
  }

  const isHttps = window.location.protocol === 'https:';
  window.gtag('js', new Date());
  window.gtag('config', measurementId, {
    send_page_view: false,
    anonymize_ip: true,
    ...(isHttps ? { cookie_flags: 'SameSite=None;Secure' } : {}),
  });

  activeMeasurementId = measurementId;
  return measurementId;
}

/**
 * Bootstraps Google Analytics 4 using build-time VITE_GA_MEASUREMENT_ID, Firebase measurementId,
 * or the live Express backend's public /api/config/public GA_MEASUREMENT_ID setting.
 */
export function bootstrapGoogleAnalytics(): Promise<string | null> {
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    const clientId = getConfiguredClientGaId();
    if (clientId) {
      return initGoogleAnalytics(clientId);
    }

    try {
      const res = await fetch(resolveApiUrl('/api/config/public'), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = (await res.json()) as { gaMeasurementId?: string | null };
        if (data?.gaMeasurementId) {
          return initGoogleAnalytics(data.gaMeasurementId);
        }
      }
    } catch {
      // Static deploy without backend or offline — remain silently unconfigured
    }

    return null;
  })();

  return bootstrapPromise;
}

let lastTrackedPagePath: string | null = null;

/**
 * Tracks a virtual SPA page_view in Google Analytics 4 when GA4 is active.
 */
export function trackPageView(pagePath: string, pageTitle?: string): void {
  if (typeof window === 'undefined' || !activeMeasurementId || typeof window.gtag !== 'function') {
    return;
  }
  const normalizedPath = pagePath.slice(0, 200);
  if (lastTrackedPagePath === normalizedPath) {
    return;
  }
  lastTrackedPagePath = normalizedPath;
  window.gtag('event', 'page_view', {
    send_to: activeMeasurementId,
    page_path: normalizedPath,
    page_title: (pageTitle || document.title || 'SAYAN NEXUS').slice(0, 120),
    page_location: window.location.href,
  });
}

/**
 * Tracks a sanitized custom GA4 event (never sends PII).
 */
export function trackEvent(eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || !activeMeasurementId || typeof window.gtag !== 'function') {
    return;
  }
  const cleanName = sanitizeAnalyticsEventName(eventName);
  if (!cleanName) return;
  window.gtag('event', cleanName, {
    send_to: activeMeasurementId,
    ...sanitizeAnalyticsParams(params),
  });
}
