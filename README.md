# SAYAN NEXUS — Full-Stack Developer Portfolio & Private Business OS

Owned and engineered by **Sayan Gain**.

SAYAN NEXUS combines a responsive, SEO-ready public developer portfolio with a protected Firebase-backed Private Business Management Portal featuring Role-Based Access Control (RBAC), Document Vault with multi-file Document Groups, Project & Task Management, Client CRM & Proposals, Double-Entry Financial Accounting, Analytics, Team Chat, Calendar, Gemini AI Automation, and CMS.

## Owner Profile Photograph Setup
1. Place Sayan Gain's real photograph at `public/assets/images/profile-photo.jpg`, **or**
2. Sign in to the Private Portal as Super Admin (`shikhagain1992@gmail.com`) and update the Profile Photograph directly inside **CMS & SEO -> Profile & Hero** (supports direct image upload/URL persisted to Cloud Firestore).

## Security & Authentication Setup
- **Super Admin**: `shikhagain1992@gmail.com` (verified email required).
- **Google Sign-In**: Enabled automatically via Firebase setup.
- **Email & Password Login / Reset**: To enable Email/Password login in addition to Google Sign-In, open the **Firebase Console -> Authentication -> Sign-in method -> Email/Password** and toggle it **Enabled**.
- **Security Rules**: Deploy `firestore.rules` and `storage.rules` to enforce default-deny, verified-email checks, strict schema validation, and PII isolation.

## Environment Variables
Copy `.env.example` to `.env` (never commit `.env`):
- `GEMINI_API_KEY`: Server-side Gemini API key for AI Email Writer, Smart Reminders, and AI Search.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Server-side Cloudinary credentials for signed Document Vault uploads.
- `GITHUB_TOKEN` (optional): Raises GitHub API rate limit for live GitHub Activity.

## GitHub Pages Deployment
1. Push this repository to GitHub (e.g., `github.com/<username>/sayan-nexus`).
2. In your GitHub repository, go to **Settings -> Pages -> Build and deployment -> Source** and choose **GitHub Actions**.
3. Pushing to `main` automatically runs `.github/workflows/deploy.yml`, building with relative asset paths (`base: './'`) so subpath URLs (`https://<username>.github.io/sayan-nexus/`) work cleanly.
4. For server-side operations (Cloudinary signing, Gemini AI) when hosted on static GitHub Pages, deploy `functions/` using `firebase deploy --only functions,firestore:rules,storage`.

## Local Development & Testing
```bash
npm install
npm run dev          # Starts Express + Vite server on http://localhost:3000
npm run build        # Builds GitHub Pages compatible dist/
npm run lint         # TypeScript type-check
npx tsx --test src/utils/nexusLogic.test.ts
```
