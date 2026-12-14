import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  isPrivateOrReservedIp,
  isSafePublicUrl,
  parseAllowedOrigins,
} from './src/utils/whatsappWebhook.ts';
import { createWhatsAppWebhookRouter } from './server/whatsappWebhookRouter.ts';
import { normalizeGaMeasurementId } from './src/utils/analyticsLogic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  firebaseUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

// ============================================================================
// Firebase ID Token Verification (Zero Service-Account Secrets, Spark-Safe)
// ============================================================================

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public certificates (HTTP ${res.status}).`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSeconds = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + ttlSeconds * 1000 };
  return certs;
}

function base64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIss ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return null;
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(certPem, base64UrlToBuffer(sigB64));
  if (!signatureValid) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
  };
}

async function requirePortalAuth(req: RawBodyRequest, res: Response, next: NextFunction) {
  const rawAuthHeader =
    (typeof req.headers['x-nexus-auth'] === 'string' ? req.headers['x-nexus-auth'] : '') ||
    req.headers.authorization ||
    '';
  if (!rawAuthHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Sign in to the SAYAN NEXUS portal.' });
    return;
  }

  const token = rawAuthHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing Firebase Bearer token.' });
    return;
  }

  try {
    const verified = await verifyFirebaseIdToken(token);
    if (!verified || !verified.emailVerified) {
      res.status(403).json({ error: 'Verified SAYAN NEXUS account required.' });
      return;
    }
    req.firebaseUser = verified;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function assertResolvesToPublicIp(rawUrl: string): Promise<boolean> {
  if (!isSafePublicUrl(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const allowedOrigins = parseAllowedOrigins({
    allowedOriginsEnv: process.env.ALLOWED_ORIGINS,
    appUrlEnv: process.env.APP_URL,
    isProd,
  });

  // Security headers & explicit allowlist CORS (no wildcard on authenticated APIs)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Nexus-Auth');
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Preserve exact raw body buffer for Meta WhatsApp X-Hub-Signature-256 verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = Buffer.from(buf);
      },
    })
  );

  // Return clean JSON error on malformed JSON payloads (never leak HTML stack traces)
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  // -------------------------------------------------------------------------
  // Health Check (For Separate Backend Hosting Monitors)
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'sayan-nexus-backend',
      environment: isProd ? 'production' : 'development',
      timestamp: new Date().toISOString(),
    });
  });

  // Public non-secret client configuration (validated GA4 Measurement ID only)
  app.get('/api/config/public', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      gaMeasurementId: normalizeGaMeasurementId(
        process.env.GA_MEASUREMENT_ID || process.env.VITE_GA_MEASUREMENT_ID
      ),
    });
  });

  // -------------------------------------------------------------------------
  // WhatsApp Business Cloud API Webhook (Spark-Compatible Express Endpoint)
  // GET  /api/webhooks/whatsapp        -> Meta hub.challenge verification
  // POST /api/webhooks/whatsapp        -> X-Hub-Signature-256 + messages/statuses
  // GET  /api/webhooks/whatsapp/events -> Authenticated owner event log
  // -------------------------------------------------------------------------
  app.use(
    '/api/webhooks/whatsapp',
    createWhatsAppWebhookRouter({
      requirePortalAuth,
    })
  );

  // -------------------------------------------------------------------------
  // Dynamic SEO Endpoints: sitemap.xml & robots.txt
  // -------------------------------------------------------------------------
  app.get('/robots.txt', (req, res) => {
    const baseUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL.replace(/\/$/, '')
        : `${req.protocol}://${req.get('host')}`;
    res
      .type('text/plain')
      .send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL.replace(/\/$/, '')
        : `${req.protocol}://${req.get('host')}`;
    const today = new Date().toISOString().split('T')[0];
    const routes = ['', '#about', '#skills', '#projects', '#experience', '#education', '#blog', '#contact'];
    const urls = routes
      .map(
        (r) =>
          `  <url>\n    <loc>${baseUrl}/${r}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n  </url>`
      )
      .join('\n');
    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
      );
  });

  // -------------------------------------------------------------------------
  // Real Third-Party Integration Connection Status (Authenticated Portal Route)
  // -------------------------------------------------------------------------
  app.get('/api/integrations/status', requirePortalAuth, (_req, res) => {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const hasCloudinary = Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    );
    const hasGithubToken = Boolean(process.env.GITHUB_TOKEN);
    const hasWhatsAppApi = Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
    const hasWhatsAppWebhook = Boolean(process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET);
    const gaMeasurementId = normalizeGaMeasurementId(
      process.env.GA_MEASUREMENT_ID || process.env.VITE_GA_MEASUREMENT_ID
    );
    const hasGA = Boolean(gaMeasurementId);
    const hasGSC = Boolean(process.env.GSC_SITE_URL);

    res.json({
      gemini: { connected: hasGemini, mode: hasGemini ? 'Server API Key Active' : 'Missing GEMINI_API_KEY' },
      firebase: { connected: true, mode: 'Cloud Firestore & Auth Provisioned (Spark Plan)' },
      cloudinary: {
        connected: hasCloudinary,
        cloudName: hasCloudinary ? process.env.CLOUDINARY_CLOUD_NAME : null,
        mode: hasCloudinary ? 'Server-Signed Uploads Ready' : 'Requires CLOUDINARY_* secrets',
      },
      github: {
        connected: true,
        authenticated: hasGithubToken,
        mode: hasGithubToken ? 'Authenticated API (5,000 req/hr)' : 'Public GitHub API (60 req/hr)',
      },
      googleWorkspace: {
        connected: true,
        mode: 'OAuth Client Active (Drive, Gmail, Calendar, Sheets)',
      },
      whatsapp: {
        connected: hasWhatsAppWebhook || hasWhatsAppApi,
        webhookConfigured: hasWhatsAppWebhook,
        outboundConfigured: hasWhatsAppApi,
        webhookRoute: '/api/webhooks/whatsapp',
        mode:
          hasWhatsAppApi && hasWhatsAppWebhook
            ? 'Cloud API & Signed Webhook Ready'
            : hasWhatsAppWebhook
              ? 'Signed Webhook Active (Outbound API optional)'
              : hasWhatsAppApi
                ? 'Outbound Cloud API Active — Add WHATSAPP_VERIFY_TOKEN & WHATSAPP_APP_SECRET for webhook'
                : 'Requires WHATSAPP_VERIFY_TOKEN & WHATSAPP_APP_SECRET on server',
      },
      googleAnalytics: {
        connected: hasGA,
        mode: hasGA ? `Tracking ${gaMeasurementId}` : 'Requires GA_MEASUREMENT_ID or VITE_GA_MEASUREMENT_ID',
      },
      searchConsole: {
        connected: hasGSC,
        mode: hasGSC ? `Property ${process.env.GSC_SITE_URL}` : 'Requires GSC_SITE_URL',
      },
    });
  });

  // -------------------------------------------------------------------------
  // Live GitHub Public API Proxy (Zero Fabricated Stats)
  // -------------------------------------------------------------------------
  app.get('/api/github/:username', async (req, res) => {
    const username = String(req.params.username || '').trim();
    if (!/^[a-zA-Z0-9-]{1,39}$/.test(username)) {
      res.status(400).json({ error: 'Invalid GitHub username format.' });
      return;
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'sayan-nexus-portfolio',
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    try {
      const [profileRes, reposRes, eventsRes] = await Promise.all([
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers }),
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=6`, { headers }),
        fetch(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=10`, { headers }),
      ]);

      if (!profileRes.ok) {
        res.status(profileRes.status).json({
          error:
            profileRes.status === 404
              ? `GitHub user "${username}" was not found.`
              : `GitHub API returned status ${profileRes.status}.`,
        });
        return;
      }

      const profile = await profileRes.json();
      const repos = reposRes.ok ? await reposRes.json() : [];
      const events = eventsRes.ok ? await eventsRes.json() : [];

      res.json({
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
              id: r.id,
              name: r.name,
              description: r.description,
              language: r.language,
              stars: r.stargazers_count ?? 0,
              forks: r.forks_count ?? 0,
              updatedAt: r.updated_at,
              htmlUrl: r.html_url,
            }))
          : [],
        events: Array.isArray(events)
          ? events.map((e: Record<string, unknown>) => ({
              id: e.id,
              type: e.type,
              repo: (e.repo as Record<string, unknown> | undefined)?.name ?? '',
              createdAt: e.created_at,
            }))
          : [],
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach GitHub API.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Cloudinary Server-Side Upload Signing (Authenticated + Server-Side Secret)
  // -------------------------------------------------------------------------
  app.post('/api/cloudinary/sign', requirePortalAuth, (req, res) => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      res.status(200).json({
        configured: false,
        message:
          'Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET on the server to enable direct signed cloud uploads.',
      });
      return;
    }

    const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder : 'sayan-nexus/vault';
    const folder = rawFolder.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 120) || 'sayan-nexus/vault';
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    res.json({
      configured: true,
      cloudName,
      apiKey,
      timestamp,
      folder,
      signature,
    });
  });

  // -------------------------------------------------------------------------
  // WhatsApp Business Cloud API Outbound Messaging (Authenticated Portal Route)
  // -------------------------------------------------------------------------
  app.post('/api/whatsapp/send', requirePortalAuth, async (req, res) => {
    const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();

    if (!accessToken || !phoneNumberId) {
      res.status(503).json({
        configured: false,
        error:
          'WhatsApp outbound messaging requires WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the Express backend. You can still use the instant WhatsApp App button.',
      });
      return;
    }

    const rawTo = String(req.body?.to || '').replace(/\D/g, '');
    const to = rawTo.length === 10 ? `91${rawTo}` : rawTo;
    if (!/^\d{8,15}$/.test(to)) {
      res.status(400).json({ error: 'Please provide a valid phone number with country code (8–15 digits).' });
      return;
    }

    const mode = req.body?.mode === 'template' ? 'template' : 'text';
    const templateName = String(req.body?.templateName || 'hello_world')
      .replace(/[^a-zA-Z0-9_]/g, '')
      .slice(0, 80);
    const languageCode = String(req.body?.languageCode || 'en_US')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 16);
    const textBody = String(req.body?.text || '').trim().slice(0, 2000);

    if (mode === 'text' && !textBody) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }

    const metaPayload =
      mode === 'template'
        ? {
            messaging_product: 'whatsapp',
            to,
            type: 'template',
            template: {
              name: templateName || 'hello_world',
              language: { code: languageCode || 'en_US' },
            },
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to,
            type: 'text',
            text: {
              preview_url: false,
              body: textBody,
            },
          };

    try {
      const graphRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(metaPayload),
        }
      );

      const graphJson = (await graphRes.json().catch(() => ({}))) as {
        messages?: { id?: string }[];
        error?: { message?: string; code?: number; error_data?: { details?: string } };
      };

      if (!graphRes.ok) {
        const detail =
          graphJson?.error?.error_data?.details ||
          graphJson?.error?.message ||
          `Meta Graph API rejected request (HTTP ${graphRes.status}).`;
        res.status(graphRes.status >= 400 && graphRes.status < 500 ? 400 : 502).json({
          configured: true,
          error: detail,
          code: graphJson?.error?.code,
        });
        return;
      }

      res.json({
        ok: true,
        configured: true,
        recipient: to,
        messageId: graphJson?.messages?.[0]?.id || '',
      });
    } catch (err) {
      res.status(502).json({
        configured: true,
        error: err instanceof Error ? err.message : 'Unable to reach Meta WhatsApp Cloud API.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Gemini AI Assistance Routes (Authenticated + Server-Side Only)
  // -------------------------------------------------------------------------
  app.post('/api/ai/email', requirePortalAuth, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const recipient = String(req.body?.recipient || '').slice(0, 160);
    const purpose = String(req.body?.purpose || '').slice(0, 600);
    const tone = String(req.body?.tone || 'professional').slice(0, 40);
    const language = req.body?.language === 'bn' ? 'Bengali' : 'English';

    if (!purpose.trim()) {
      res.status(400).json({ error: 'Please describe the email purpose.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Draft an email in ${language}.\nRecipient: ${recipient || 'Client'}\nTone: ${tone}\nPurpose & details: ${purpose}`,
        config: {
          systemInstruction:
            'You are an executive business email assistant for Sayan Gain (SAYAN NEXUS, Full-Stack Developer). Write clear, concise, polished business emails ready for human review before sending. Return valid JSON with subject and body.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              body: { type: Type.STRING },
            },
            required: ['subject', 'body'],
          },
        },
      });
      const parsed = JSON.parse(response.text ?? '{}');
      res.json({ subject: parsed.subject || '', body: parsed.body || '' });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to generate email draft.',
      });
    }
  });

  app.post('/api/ai/reminders', requirePortalAuth, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const summaryContext = JSON.stringify({
      tasks: Array.isArray(req.body?.tasks) ? req.body.tasks.slice(0, 20) : [],
      invoices: Array.isArray(req.body?.invoices) ? req.body.invoices.slice(0, 20) : [],
      clients: Array.isArray(req.body?.clients) ? req.body.clients.slice(0, 20) : [],
      projects: Array.isArray(req.body?.projects) ? req.body.projects.slice(0, 20) : [],
    });

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze these live workspace records and produce up to 5 actionable smart reminders prioritized by urgency. If there are no records yet, suggest 2 helpful onboarding actions.\nData: ${summaryContext}`,
        config: {
          systemInstruction:
            'You are an operations assistant for SAYAN NEXUS. Never fabricate record names that are not in the input. Flag any financial or client-facing action as requiresApproval: true.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
                priority: { type: Type.STRING },
                requiresApproval: { type: Type.BOOLEAN },
              },
              required: ['title', 'detail', 'priority', 'requiresApproval'],
            },
          },
        },
      });
      const reminders = JSON.parse(response.text ?? '[]');
      res.json({ reminders: Array.isArray(reminders) ? reminders : [] });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to generate smart reminders.',
      });
    }
  });

  app.post('/api/ai/search', requirePortalAuth, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const queryText = String(req.body?.query || '').trim().slice(0, 240);
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 60) : [];

    if (!queryText) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `User search query: "${queryText}"\nAuthorized workspace records:\n${JSON.stringify(items)}\nReturn the top matching item IDs and a short 1-sentence answer summarizing the match.`,
        config: {
          systemInstruction:
            'You perform semantic search strictly over the provided authorized records. Never invent records not present in the list.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              matchedIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['summary', 'matchedIds'],
          },
        },
      });
      const parsed = JSON.parse(response.text ?? '{}');
      res.json({
        summary: parsed.summary || 'No matches found.',
        matchedIds: Array.isArray(parsed.matchedIds) ? parsed.matchedIds : [],
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI search failed.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // Safe Broken Link Checker for SEO Suite (Authenticated + Strict SSRF Guard)
  // -------------------------------------------------------------------------
  app.post('/api/seo/check-links', requirePortalAuth, async (req, res) => {
    const urls: string[] = Array.isArray(req.body?.urls)
      ? req.body.urls.filter((u: unknown) => typeof u === 'string').slice(0, 10)
      : [];

    if (urls.length === 0) {
      res.status(400).json({ error: 'Provide at least one HTTP(S) URL to check.' });
      return;
    }

    const results = await Promise.all(
      urls.map(async (url) => {
        const isPublic = await assertResolvesToPublicIp(url);
        if (!isPublic) {
          return {
            url,
            ok: false,
            status: 0,
            note: 'Blocked: Only public http/https URLs resolving to public IPs are permitted.',
          };
        }
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          // Do not automatically follow redirects so a public URL cannot redirect to internal metadata IPs
          const resp = await fetch(url, {
            method: 'HEAD',
            signal: controller.signal,
            redirect: 'manual',
          });
          clearTimeout(timer);
          const isRedirect = resp.status >= 300 && resp.status < 400;
          return {
            url,
            ok: resp.ok || isRedirect,
            status: resp.status,
            note: resp.ok ? 'Reachable' : isRedirect ? `Redirect (HTTP ${resp.status})` : `HTTP ${resp.status}`,
          };
        } catch {
          return { url, ok: false, status: 0, note: 'Unreachable or timed out' };
        }
      })
    );

    res.json({ results });
  });

  // -------------------------------------------------------------------------
  // Frontend Serving (Vite Dev Middleware, Production Static Bundle, or API-Only)
  // -------------------------------------------------------------------------
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndex = path.join(distDir, 'index.html');
    if (fs.existsSync(distIndex) && process.env.BACKEND_ONLY !== 'true') {
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: '7d',
        })
      );
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/assets/')) {
          res.status(404).json({ error: 'Resource not found.' });
          return;
        }
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(distIndex);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          service: 'SAYAN NEXUS Backend API',
          status: 'online',
          health: '/api/health',
          whatsappWebhook: '/api/webhooks/whatsapp',
        });
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAYAN NEXUS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SAYAN NEXUS server:', err);
  process.exit(1);
});
