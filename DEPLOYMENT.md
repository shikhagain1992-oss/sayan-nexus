# SAYAN NEXUS — GitHub, Frontend, Backend & WhatsApp Deployment Guide

This document describes the complete, reproducible deployment workflow for **SAYAN NEXUS** (`https://github.com/shikhagain1992-oss/sayan-nexus`) while keeping Firebase on the **free Spark plan**.

---

## 1. GitHub Pages Frontend Deployment (Automated via GitHub Actions)

Every push to `main` (or manual trigger via **Actions → Deploy SAYAN NEXUS to GitHub Pages → Run workflow**) runs `.github/workflows/deploy.yml`:

1. Checks out `main` and installs **Bun** (`oven-sh/setup-bun@v2`).
2. Installs exact dependency versions via `bun install --frozen-lockfile` using the committed `bun.lock`.
3. Runs TypeScript verification (`bun run lint`) and unit tests (`bun run test`).
4. Builds the static frontend with `VITE_BASE_PATH=/sayan-nexus/` (and optional `vars.VITE_API_BASE_URL` if your Express backend is live).
5. Verifies `dist/index.html`, `dist/404.html`, `dist/.nojekyll`, `dist/robots.txt`, `dist/sitemap.xml`, and `/sayan-nexus/assets/` asset references.
6. Uploads `./dist` and deploys to GitHub Pages (`https://shikhagain1992-oss.github.io/sayan-nexus/`).

### One-Time GitHub Repository Settings
1. Open **GitHub Repository → Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. *(Optional, once your Express backend is deployed)* Open **Settings → Secrets and variables → Actions → Variables** and add:
   - `VITE_API_BASE_URL` = `https://your-express-backend-url` (no trailing slash).

---

## 2. Required Firebase Console Configuration (Free Spark Plan)

No Firebase billing upgrade or Cloud Functions deployment is required.

1. Open **Firebase Console** for project `spring-reference-2vxch`.
2. Go to **Authentication → Settings → Authorized domains → Add domain**:
   - Add `shikhagain1992-oss.github.io`
   - *(Optional)* Add any custom domain you link later.
3. Go to **Authentication → Sign-in method**:
   - Verify **Google** is enabled.
   - Toggle **Email/Password** on if you want Email/Password login and password reset enabled alongside Google Sign-In.
4. Keep `firestore.rules` and `storage.rules` intact — do **not** commit any Firebase Admin service account JSON files.

---

## 3. Separate Express Backend Deployment (API + WhatsApp Webhook)

GitHub Pages only hosts static HTML/CSS/JS. Deploy `server.ts` separately to any Node/Bun HTTPS host (for example, Render Free/Starter via the included `render.yaml`, Railway, Fly.io, Google Cloud Run, or a VPS).

### Required Backend Environment Variables (Set in Host Dashboard — Never Commit)
| Variable | Purpose |
|---|---|
| `NODE_ENV` | `production` |
| `BACKEND_ONLY` | `true` (serves API + `/api/health` + WhatsApp webhook without requiring `dist/`) |
| `ALLOWED_ORIGINS` | `https://shikhagain1992-oss.github.io` (explicit CORS allowlist; never `*`) |
| `WHATSAPP_VERIFY_TOKEN` | Secret string you choose for Meta webhook `GET` challenge verification |
| `WHATSAPP_APP_SECRET` | Meta App Secret for verifying `X-Hub-Signature-256` on `POST` webhooks |
| `WHATSAPP_ACCESS_TOKEN` | *(Optional)* Meta WhatsApp Cloud API access token for outbound sends |
| `WHATSAPP_PHONE_NUMBER_ID` | *(Optional)* Meta WhatsApp phone number ID |
| `GEMINI_API_KEY` | *(Optional)* Server-side Gemini API key for AI Email, Reminders & Search |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | *(Optional)* Server-side Cloudinary upload signing |
| `GITHUB_TOKEN` | *(Optional)* Raises GitHub API rate limit from 60/hr to 5,000/hr |

### Health Check Endpoint
- `GET https://<your-backend-host>/api/health` → returns `{ "ok": true, "service": "sayan-nexus-backend", ... }`.

---

## 4. Meta WhatsApp Business Cloud API Webhook Setup

Once your Express backend is reachable over HTTPS:

1. Open **Meta for Developers → Your App → WhatsApp → Configuration → Webhook**.
2. Set **Callback URL** to:
   `https://<your-backend-host>/api/webhooks/whatsapp`
3. Set **Verify token** to the exact value stored in your backend's `WHATSAPP_VERIFY_TOKEN` environment variable.
4. Click **Verify and save** — Express validates `hub.mode=subscribe` and `hub.verify_token` in constant time and echoes `hub.challenge`.
5. Subscribe to the `messages` webhook field. Every incoming `POST` delivery is cryptographically verified against `X-Hub-Signature-256` using `WHATSAPP_APP_SECRET` over the exact raw request bytes before processing.
