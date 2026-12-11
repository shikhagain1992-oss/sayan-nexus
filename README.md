# SAYAN NEXUS — Full-Stack Developer Portfolio & Private Business OS

Owned and engineered by **Sayan Gain**.

SAYAN NEXUS combines a responsive, SEO-ready public developer portfolio with a protected Firebase-backed Private Business Management Portal featuring Role-Based Access Control (RBAC), photo-first Document Vault, Project & Task Management, Client CRM & Proposals, Double-Entry Financial Accounting, Analytics, Team Chat, Calendar, Gemini AI Automation, CMS, and a separately deployable Express API with WhatsApp Business Cloud API webhook support.

---

## Architecture & Hosting Separation

| Layer | Runtime | Hosting |
|---|---|---|
| **Static Frontend** | React + Vite + TypeScript | GitHub Pages (`https://shikhagain1992-oss.github.io/sayan-nexus/`) |
| **Auth & Database** | Firebase Auth + Cloud Firestore | Firebase **Spark (Free)** Plan |
| **Express Backend & Webhooks** | Node.js / Bun + Express (`server.ts`) | Separate HTTPS host (e.g., Render / Railway / Cloud Run / VPS) |

> **Important:** GitHub Pages only serves static frontend files and cannot run `server.ts`. Firebase stays on the free Spark plan — Firebase Cloud Functions (`functions/`) are **not** required for the WhatsApp webhook or backend routes.

---

## Package Manager

This repository uses **Bun** with the committed `bun.lock` lockfile as its single consistent package manager across local development and GitHub Actions CI/CD.

```bash
bun install --frozen-lockfile   # Reproducible install from bun.lock
bun run dev                     # Starts Express + Vite dev server on http://localhost:3000
bun run lint                    # TypeScript check (tsc --noEmit)
bun run lint:rules              # Validates firestore.rules via ESLint security rules
bun run test                    # Runs unit tests (core logic + WhatsApp webhook + SSRF/CORS)
bun run build:pages             # Production frontend build for /sayan-nexus/
```

---

## Owner Profile Photograph Setup
1. Place Sayan Gain's real photograph at `public/assets/images/profile-photo.jpg`, **or**
2. Sign in to the Private Portal as Super Admin (`shikhagain1992@gmail.com`) and update the Profile Photograph in **CMS & SEO -> Profile & Hero** (persisted to Cloud Firestore).

---

## Security & Firebase Setup (Free Spark Plan)
- **Super Admin**: `shikhagain1992@gmail.com` (verified email required).
- **Authorized Production Domain**: In **Firebase Console → Authentication → Settings → Authorized domains**, add `shikhagain1992-oss.github.io` so Google Sign-In and Firebase Auth work on GitHub Pages.
- **Email/Password Sign-In**: Enable **Firebase Console → Authentication → Sign-in method → Email/Password** if you want email login alongside Google Sign-In.
- **Protected Backend Routes**: `/api/ai/*`, `/api/cloudinary/sign`, `/api/seo/check-links`, and `/api/integrations/status` verify the caller's Firebase ID Token (`Authorization: Bearer <token>`) using Google's public x509 certificates (no Firebase Admin private keys needed).
- **WhatsApp Business Cloud API Webhook**: `GET /api/webhooks/whatsapp` (constant-time `WHATSAPP_VERIFY_TOKEN` verification) and `POST /api/webhooks/whatsapp` (strict `X-Hub-Signature-256` HMAC-SHA256 validation over raw request bytes using `WHATSAPP_APP_SECRET`).

---

## Environment Variables & Full Deployment Guide

Copy `.env.example` to `.env` for local backend work (never commit `.env` or service account files).

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for complete step-by-step GitHub Pages, Firebase, Express backend, and WhatsApp Webhook setup instructions.
