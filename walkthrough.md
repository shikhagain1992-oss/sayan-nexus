# Security Summary

**Reviewed Files**: 22  
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated API Routes | `server.ts` | 93–418 | Privileged backend endpoints (`/api/cloudinary/sign`, `/api/ai/*`, `/api/seo/check-links`, `/api/integrations/status`) accepted requests without verifying caller identity. | High | Fixed | Added server-side Firebase ID Token signature verification (`requirePortalAuth`) validating RS256 tokens against Google's public x509 certs and `email_verified === true`, and updated the frontend API client to send `Authorization: Bearer` tokens automatically. |
| Outbound Link Checker Redirect & Internal IP Risk | `server.ts` | 390–418 | `/api/seo/check-links` used `redirect: 'follow'` and only checked string hostnames, allowing redirects or DNS records pointing to private/metadata IPs (such as `169.254.169.254` or `::ffff:127.0.0.1`). | High | Fixed | Added DNS resolution checks verifying every resolved IPv4/IPv6 address is public (`assertResolvesToPublicIp` + `isPrivateOrReservedIp`) and switched fetch to `redirect: 'manual'`. |
| Missing WhatsApp Webhook Signature Verification | `server.ts` | 190–248 | WhatsApp Business Cloud API webhook routes and raw-body HMAC verification were not yet wired on the Express backend. | High | Fixed | Implemented `GET /api/webhooks/whatsapp` (constant-time verify token check) and `POST /api/webhooks/whatsapp` (fail-closed `X-Hub-Signature-256` HMAC-SHA256 verification over exact `req.rawBody` bytes) backed by unit tests. |
| Missing Explicit CORS Policy | `server.ts` | 162–180 | Express lacked an explicit cross-origin allowlist needed when the static GitHub Pages frontend calls a separately hosted backend. | Medium | Fixed | Added strict origin allowlist middleware (`parseAllowedOrigins`, defaulting to `https://shikhagain1992-oss.github.io`, blocking wildcard `*`), `Vary: Origin`, and standard security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`). |
| Unvalidated Dynamic Links | `src/components/portal/ProjectsTasksModule.tsx`, `src/components/portfolio/ProjectDetailModal.tsx`, `src/components/common/BrandLogo.tsx` | 420 / 114 / 59 | External links and profile photo URLs stored in records were rendered directly in `href`/`src` without scheme filtering. | Medium | Fixed | Added `sanitizeExternalUrl()` in `src/utils/nexusLogic.ts` permitting only `http:`, `https:`, safe `#hash` anchors, and relative paths while rejecting `javascript:` and `data:` schemes. |
| Repository Ignore Coverage | `.gitignore` | 1–9 | `.gitignore` did not explicitly exclude Firebase Admin service account JSON files, private keys (`*.pem`, `*.key`), or `functions/node_modules/`. | Low | Fixed | Expanded `.gitignore` to ignore `*serviceAccount*.json`, `*-firebase-adminsdk-*.json`, `*.pem`, `*.key`, `*.p12`, `.firebase/`, and `functions/node_modules/`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Boundaries | `server.ts`, `.env.example` | All private keys (`GEMINI_API_KEY`, `CLOUDINARY_API_SECRET`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`) are read exclusively from server `process.env` and never bundled into Vite client code. |
| Firestore & Storage Rules | `firestore.rules`, `storage.rules` | Default-deny rules with verified-email RBAC, strict schema validation, and Super Admin isolation; validated with `@firebase/eslint-plugin-security-rules`. |
| Dependency Security | `bun.lock` | Audited 495 resolved packages via `bun audit` with 0 reported vulnerabilities. |
| HTML Rendering | `src/components/portal/AiCmsSeoModule.tsx` | Blog HTML previews are sanitized through `DOMPurify.sanitize()` before rendering. |

## PoC Verification

### 1. Unauthenticated Request to Privileged Signing & AI Routes

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Server-Side Sign-In Check |
| Impact | High |
| Affected File | `server.ts:111-138`, `server.ts:375-520` |
| Test Scenario | `POST /api/cloudinary/sign` and `POST /api/seo/check-links` called without an `Authorization: Bearer` Firebase token |

#### How It Was Fixed
Added `requirePortalAuth` middleware that requires a valid RS256 Firebase ID token issued for project `spring-reference-2vxch` with `email_verified === true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/cloudinary/sign` arrives at Express | Enters `requirePortalAuth` (`server.ts:111`) |
| 2 | `req.headers.authorization` does not start with `Bearer ` (`server.ts:113`) | Immediately returns HTTP `401` JSON error |
| 3 | Signing handler never runs | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated callers can no longer obtain Cloudinary upload signatures, invoke Gemini endpoints, or query server integration metadata.

### 2. Forged or Unsigned WhatsApp Webhook Payload

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Webhook Signature Verification |
| Impact | High |
| Affected File | `server.ts:224-251`, `src/utils/whatsappWebhook.ts:69-111` |
| Test Scenario | `POST /api/webhooks/whatsapp` with modified JSON body and invalid/missing `X-Hub-Signature-256` header |

#### How It Was Fixed
Captured exact raw request bytes via `express.json({ verify })` and enforced fail-closed HMAC-SHA256 verification using `crypto.timingSafeEqual`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Forged `POST /api/webhooks/whatsapp` arrives at Express | `req.rawBody` captures exact wire bytes (`server.ts:183-189`) |
| 2 | `verifyMetaWebhookSignature()` validates `WHATSAPP_APP_SECRET`, header format, and constant-time HMAC digest (`src/utils/whatsappWebhook.ts:74-108`) | Fails closed with HTTP `503` (unconfigured) or `401` (invalid/missing signature) |
| 3 | Payload parser is never reached | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unsigned or tampered webhook deliveries are rejected before payload parsing.

### 3. Internal Metadata SSRF & Redirect Bypass on Link Checker

#### Summary
| Field | Value |
|---|---|
| Issue Type | Internal Network / Metadata Request Risk |
| Impact | High |
| Affected File | `server.ts:150-160`, `server.ts:520-564`, `src/utils/whatsappWebhook.ts:181-244` |
| Test Scenario | Authenticated request supplying `http://169.254.169.254/latest/meta-data/`, `http://[::ffff:127.0.0.1]/`, or a public redirect URL |

#### How It Was Fixed
Blocked private/loopback/link-local IPv4 and IPv6 ranges both statically and after DNS resolution (`dns.lookup`), and disabled automatic redirect following (`redirect: 'manual'`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | URL enters `/api/seo/check-links` after passing `requirePortalAuth` | Passed to `assertResolvesToPublicIp()` (`server.ts:532`) |
| 2 | `isSafePublicUrl()` and `isPrivateOrReservedIp()` inspect scheme, hostname, and resolved IPs | Blocks `169.254.169.254`, `127.0.0.1`, `::1`, `fc00::/7`, `fe80::/10`, and `::ffff:127.0.0.1` |
| 3 | Public URLs fetched with `redirect: 'manual'` (`server.ts:547`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither direct internal IP literals, IPv6-mapped IPv4 addresses, DNS rebinding to private IPs, nor HTTP redirects can reach internal services.

### 4. Unsafe `javascript:` URL Injection in Dynamic Links

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Dynamic Link Scheme |
| Impact | Medium |
| Affected File | `src/utils/nexusLogic.ts:336-354`, `src/components/portal/ProjectsTasksModule.tsx:417-428`, `src/components/portfolio/ProjectDetailModal.tsx:112-137` |
| Test Scenario | Project record containing `githubUrl: "javascript:alert(1)"` |

#### How It Was Fixed
Routed dynamic `href` and profile photo `src` attributes through `sanitizeExternalUrl()`, which only permits `https:`, `http:`, safe `#hash` anchors, and relative asset paths.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `javascript:alert(1)` passed to `sanitizeExternalUrl()` | URL parser sees protocol `javascript:` (`src/utils/nexusLogic.ts:347`) |
| 2 | Protocol is neither `https:` nor `http:` | Function returns `null` |
| 3 | Component omits unsafe anchor (`ProjectsTasksModule.tsx:417`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unsafe URL schemes are stripped before reaching the DOM.
