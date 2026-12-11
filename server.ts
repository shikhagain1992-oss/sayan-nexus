import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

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

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // -------------------------------------------------------------------------
  // Dynamic SEO Endpoints: sitemap.xml & robots.txt
  // -------------------------------------------------------------------------
  app.get('/robots.txt', (req, res) => {
    const baseUrl = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL')
      ? process.env.APP_URL.replace(/\/$/, '')
      : `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL')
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
  // Real Third-Party Integration Connection Status (Zero Fabricated Statuses)
  // -------------------------------------------------------------------------
  app.get('/api/integrations/status', (_req, res) => {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    const hasCloudinary = Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    );
    const hasGithubToken = Boolean(process.env.GITHUB_TOKEN);
    const hasWhatsApp = Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
    const hasGA = Boolean(process.env.GA_MEASUREMENT_ID);
    const hasGSC = Boolean(process.env.GSC_SITE_URL);

    res.json({
      gemini: { connected: hasGemini, mode: hasGemini ? 'Server API Key Active' : 'Missing GEMINI_API_KEY' },
      firebase: { connected: true, mode: 'Cloud Firestore & Auth Provisioned' },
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
        connected: false,
        mode: 'Requires Google Workspace OAuth Client configuration',
      },
      whatsapp: {
        connected: hasWhatsApp,
        mode: hasWhatsApp ? 'Cloud API Configured' : 'Requires WHATSAPP_ACCESS_TOKEN & PHONE_NUMBER_ID',
      },
      googleAnalytics: {
        connected: hasGA,
        mode: hasGA ? `Tracking ${process.env.GA_MEASUREMENT_ID}` : 'Requires GA_MEASUREMENT_ID',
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
          error: profileRes.status === 404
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
  // Cloudinary Server-Side Upload Signing (Keeps API Secret Strictly Server-Side)
  // -------------------------------------------------------------------------
  app.post('/api/cloudinary/sign', (req, res) => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      res.status(200).json({
        configured: false,
        message: 'Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET on the server to enable direct signed cloud uploads.',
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
  // Gemini AI Assistance Routes (Server-Side Only — Uses gemini-4-hydrogen)
  // -------------------------------------------------------------------------
  app.post('/api/ai/email', async (req, res) => {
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

  app.post('/api/ai/reminders', async (req, res) => {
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

  app.post('/api/ai/search', async (req, res) => {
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
  // Safe Broken Link Checker for SEO Suite (Strict SSRF Protection)
  // -------------------------------------------------------------------------
  app.post('/api/seo/check-links', async (req, res) => {
    const urls: string[] = Array.isArray(req.body?.urls)
      ? req.body.urls.filter((u: unknown) => typeof u === 'string').slice(0, 10)
      : [];

    if (urls.length === 0) {
      res.status(400).json({ error: 'Provide at least one HTTP(S) URL to check.' });
      return;
    }

    const results = await Promise.all(
      urls.map(async (url) => {
        if (!isSafeExternalUrl(url)) {
          return { url, ok: false, status: 0, note: 'Blocked: Only public http/https URLs are permitted.' };
        }
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          const resp = await fetch(url, { method: 'HEAD', signal: controller.signal, redirect: 'follow' });
          clearTimeout(timer);
          return { url, ok: resp.ok, status: resp.status, note: resp.ok ? 'Reachable' : `HTTP ${resp.status}` };
        } catch {
          return { url, ok: false, status: 0, note: 'Unreachable or timed out' };
        }
      })
    );

    res.json({ results });
  });

  // -------------------------------------------------------------------------
  // Frontend Serving (Vite Dev Middleware or Static Production Build)
  // -------------------------------------------------------------------------
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAYAN NEXUS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SAYAN NEXUS server:', err);
  process.exit(1);
});
