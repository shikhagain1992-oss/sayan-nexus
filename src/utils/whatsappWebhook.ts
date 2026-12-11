import crypto from 'crypto';
import net from 'net';

export interface WhatsAppVerifyParams {
  mode: string | undefined;
  token: string | undefined;
  challenge: string | undefined;
  expectedToken: string | undefined;
}

export interface WhatsAppVerifyResult {
  ok: boolean;
  status: number;
  challenge?: string;
  error?: string;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Verifies Meta WhatsApp Business Cloud API GET webhook subscription challenges.
 * Uses constant-time token comparison and fails closed when WHATSAPP_VERIFY_TOKEN is unset.
 */
export function verifyWhatsAppSubscription(params: WhatsAppVerifyParams): WhatsAppVerifyResult {
  const expected = (params.expectedToken || '').trim();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: 'WHATSAPP_VERIFY_TOKEN is not configured on the server.',
    };
  }

  const mode = (params.mode || '').trim();
  const token = (params.token || '').trim();
  const challenge = (params.challenge || '').trim();

  if (mode !== 'subscribe' || !token || !challenge) {
    return {
      ok: false,
      status: 403,
      error: 'Invalid WhatsApp webhook verification parameters.',
    };
  }

  if (!timingSafeTextEqual(token, expected)) {
    return {
      ok: false,
      status: 403,
      error: 'WhatsApp webhook verify token mismatch.',
    };
  }

  return {
    ok: true,
    status: 200,
    challenge,
  };
}

export interface MetaSignatureVerifyResult {
  ok: boolean;
  status: number;
  error?: string;
}

/**
 * Verifies Meta X-Hub-Signature-256 (sha256=<hex>) HMAC-SHA256 against the exact raw HTTP body bytes.
 * Fails closed when WHATSAPP_APP_SECRET is missing or signature is malformed/invalid.
 */
export function verifyMetaWebhookSignature(params: {
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
  appSecret: string | undefined;
}): MetaSignatureVerifyResult {
  const secret = (params.appSecret || '').trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'WHATSAPP_APP_SECRET is not configured on the server.',
    };
  }

  if (!params.rawBody || !Buffer.isBuffer(params.rawBody) || params.rawBody.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Missing raw webhook request body.',
    };
  }

  const header = (params.signatureHeader || '').trim();
  if (!/^sha256=[a-fA-F0-9]{64}$/.test(header)) {
    return {
      ok: false,
      status: 401,
      error: 'Missing or malformed X-Hub-Signature-256 header.',
    };
  }

  const providedHex = header.slice('sha256='.length).toLowerCase();
  const expectedHex = crypto.createHmac('sha256', secret).update(params.rawBody).digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid WhatsApp webhook signature.',
    };
  }

  return { ok: true, status: 200 };
}

export interface ParsedWhatsAppWebhookSummary {
  validObject: boolean;
  messagesReceived: number;
  statusesReceived: number;
  events: Array<{
    kind: 'message' | 'status';
    phoneNumberId: string;
    id: string;
    detail: string;
    timestamp: string;
  }>;
}

/**
 * Safely parses a WhatsApp Business Cloud API webhook JSON payload without throwing
 * and without returning raw message text or personal phone numbers for logs.
 */
export function parseWhatsAppWebhookEvents(payload: unknown): ParsedWhatsAppWebhookSummary {
  if (!payload || typeof payload !== 'object') {
    return { validObject: false, messagesReceived: 0, statusesReceived: 0, events: [] };
  }
  const root = payload as Record<string, unknown>;
  if (root.object !== 'whatsapp_business_account' || !Array.isArray(root.entry)) {
    return { validObject: false, messagesReceived: 0, statusesReceived: 0, events: [] };
  }

  const events: ParsedWhatsAppWebhookSummary['events'] = [];
  let messagesReceived = 0;
  let statusesReceived = 0;

  for (const entry of root.entry) {
    const changes = Array.isArray((entry as Record<string, unknown>)?.changes)
      ? ((entry as Record<string, unknown>).changes as Record<string, unknown>[])
      : [];
    for (const change of changes) {
      if (change?.field !== 'messages') continue;
      const value = (change.value || {}) as Record<string, unknown>;
      const metadata = (value.metadata || {}) as Record<string, unknown>;
      const phoneNumberId = String(metadata.phone_number_id || '');

      if (Array.isArray(value.messages)) {
        for (const msg of value.messages as Record<string, unknown>[]) {
          messagesReceived += 1;
          events.push({
            kind: 'message',
            phoneNumberId,
            id: String(msg.id || ''),
            detail: String(msg.type || 'unknown'),
            timestamp: String(msg.timestamp || ''),
          });
        }
      }

      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses as Record<string, unknown>[]) {
          statusesReceived += 1;
          events.push({
            kind: 'status',
            phoneNumberId,
            id: String(st.id || ''),
            detail: String(st.status || 'unknown'),
            timestamp: String(st.timestamp || ''),
          });
        }
      }
    }
  }

  return {
    validObject: true,
    messagesReceived,
    statusesReceived,
    events,
  };
}

/**
 * Checks whether an IPv4 or IPv6 literal belongs to a loopback, private, link-local,
 * carrier-grade NAT, or reserved internal range (SSRF guard).
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses in both dotted-decimal (::ffff:127.0.0.1)
  // and WHATWG URL hex-normalized form (::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice('::ffff:'.length);
    if (net.isIPv4(rest)) {
      return isPrivateOrReservedIp(rest);
    }
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const decodedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(decodedV4);
    }
    return true;
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // AWS/GCP link-local metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // link-local fe80::/10
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }

  return false;
}

/**
 * Validates that a URL is public http/https and does not target localhost, internal DNS names, or private IP literals.
 */
export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.home.arpa')
    ) {
      return false;
    }

    if (net.isIP(host) !== 0) {
      return !isPrivateOrReservedIp(host);
    }

    return host.includes('.');
  } catch {
    return false;
  }
}

/**
 * Computes the explicit CORS allowlist from environment configuration.
 * Never returns '*' so authenticated endpoints stay protected against cross-origin abuse.
 */
export function parseAllowedOrigins(options: {
  allowedOriginsEnv?: string;
  appUrlEnv?: string;
  isProd: boolean;
}): Set<string> {
  const origins = new Set<string>(['https://shikhagain1992-oss.github.io']);

  const addOrigin = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed || trimmed === 'MY_APP_URL' || trimmed === '*') return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore invalid origin entries
    }
  };

  if (options.appUrlEnv) {
    addOrigin(options.appUrlEnv);
  }

  if (options.allowedOriginsEnv) {
    for (const part of options.allowedOriginsEnv.split(',')) {
      addOrigin(part);
    }
  }

  if (!options.isProd) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
  }

  return origins;
}
