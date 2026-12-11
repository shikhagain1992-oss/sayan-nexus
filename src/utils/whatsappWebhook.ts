import crypto from 'crypto';
import net from 'net';

// ============================================================================
// 1. WhatsApp Business Cloud API — Verification & HMAC Signature Validation
// ============================================================================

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
 * Verifies Meta X-Hub-Signature-256 (sha256=<hex>) HMAC-SHA256 against exact raw HTTP body bytes.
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

// ============================================================================
// 2. Structured Incoming Message & Message Status Event Parsing
// ============================================================================

export type WhatsAppMessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'sticker'
  | 'location'
  | 'contacts'
  | 'interactive'
  | 'button'
  | 'reaction'
  | 'order'
  | 'system'
  | 'unknown';

export type WhatsAppStatusState = 'sent' | 'delivered' | 'read' | 'failed' | 'deleted' | 'unknown';

export interface ParsedWhatsAppMessage {
  kind: 'message';
  dedupeKey: string;
  entryId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  messageId: string;
  fromMasked: string;
  senderName: string;
  type: WhatsAppMessageType;
  timestamp: string;
  textPreview: string;
  mediaId?: string;
  mimeType?: string;
  interactiveId?: string;
  receivedAt: string;
}

export interface ParsedWhatsAppStatus {
  kind: 'status';
  dedupeKey: string;
  entryId: string;
  phoneNumberId: string;
  messageId: string;
  recipientMasked: string;
  status: WhatsAppStatusState;
  timestamp: string;
  conversationId?: string;
  pricingCategory?: string;
  errorCode?: number;
  errorTitle?: string;
  receivedAt: string;
}

export type ParsedWhatsAppEvent = ParsedWhatsAppMessage | ParsedWhatsAppStatus;

export interface ParsedWhatsAppWebhookSummary {
  validObject: boolean;
  messagesReceived: number;
  statusesReceived: number;
  messages: ParsedWhatsAppMessage[];
  statuses: ParsedWhatsAppStatus[];
  events: ParsedWhatsAppEvent[];
}

export function maskPhoneNumber(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return 'unknown';
  if (digits.length <= 4) return `****${digits}`;
  return `${'*'.repeat(Math.min(8, digits.length - 4))}${digits.slice(-4)}`;
}

function normalizeMessageType(raw: unknown): WhatsAppMessageType {
  const t = String(raw || '').toLowerCase();
  const known: WhatsAppMessageType[] = [
    'text',
    'image',
    'video',
    'audio',
    'document',
    'sticker',
    'location',
    'contacts',
    'interactive',
    'button',
    'reaction',
    'order',
    'system',
  ];
  return known.includes(t as WhatsAppMessageType) ? (t as WhatsAppMessageType) : 'unknown';
}

function normalizeStatusState(raw: unknown): WhatsAppStatusState {
  const s = String(raw || '').toLowerCase();
  const known: WhatsAppStatusState[] = ['sent', 'delivered', 'read', 'failed', 'deleted'];
  return known.includes(s as WhatsAppStatusState) ? (s as WhatsAppStatusState) : 'unknown';
}

function extractMessagePreview(
  msg: Record<string, unknown>,
  type: WhatsAppMessageType
): { textPreview: string; mediaId?: string; mimeType?: string; interactiveId?: string } {
  const clean = (val: unknown, maxLen = 280) =>
    String(val || '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, maxLen);

  switch (type) {
    case 'text': {
      const textObj = (msg.text || {}) as Record<string, unknown>;
      return { textPreview: clean(textObj.body) };
    }
    case 'image':
    case 'video':
    case 'audio':
    case 'document':
    case 'sticker': {
      const mediaObj = (msg[type] || {}) as Record<string, unknown>;
      const label = clean(mediaObj.caption || mediaObj.filename || `[${type}]`);
      return {
        textPreview: label,
        mediaId: clean(mediaObj.id, 120) || undefined,
        mimeType: clean(mediaObj.mime_type, 80) || undefined,
      };
    }
    case 'interactive': {
      const interactive = (msg.interactive || {}) as Record<string, unknown>;
      const btn = interactive.button_reply as Record<string, unknown> | undefined;
      const list = interactive.list_reply as Record<string, unknown> | undefined;
      const reply = btn || list || {};
      return {
        textPreview: clean(reply.title || reply.description || '[interactive]'),
        interactiveId: clean(reply.id, 120) || undefined,
      };
    }
    case 'button': {
      const button = (msg.button || {}) as Record<string, unknown>;
      return {
        textPreview: clean(button.text || button.payload || '[button]'),
        interactiveId: clean(button.payload, 120) || undefined,
      };
    }
    case 'location': {
      const loc = (msg.location || {}) as Record<string, unknown>;
      const coords =
        loc.latitude !== undefined && loc.longitude !== undefined
          ? `${loc.latitude}, ${loc.longitude}`
          : '';
      return { textPreview: clean(loc.name || loc.address || coords || '[location]') };
    }
    case 'reaction': {
      const reaction = (msg.reaction || {}) as Record<string, unknown>;
      return { textPreview: clean(reaction.emoji || '[reaction]', 32) };
    }
    case 'contacts':
      return { textPreview: '[contact card shared]' };
    case 'order':
      return { textPreview: '[catalog order received]' };
    case 'system': {
      const sys = (msg.system || {}) as Record<string, unknown>;
      return { textPreview: clean(sys.body || '[system event]') };
    }
    default:
      return { textPreview: `[${type}]` };
  }
}

/**
 * Safely parses a WhatsApp Business Cloud API webhook JSON payload into typed message
 * and delivery status events without throwing on unexpected fields and while masking raw phone numbers.
 */
export function parseWhatsAppWebhookEvents(payload: unknown): ParsedWhatsAppWebhookSummary {
  if (!payload || typeof payload !== 'object') {
    return {
      validObject: false,
      messagesReceived: 0,
      statusesReceived: 0,
      messages: [],
      statuses: [],
      events: [],
    };
  }

  const root = payload as Record<string, unknown>;
  if (root.object !== 'whatsapp_business_account' || !Array.isArray(root.entry)) {
    return {
      validObject: false,
      messagesReceived: 0,
      statusesReceived: 0,
      messages: [],
      statuses: [],
      events: [],
    };
  }

  const receivedAt = new Date().toISOString();
  const messages: ParsedWhatsAppMessage[] = [];
  const statuses: ParsedWhatsAppStatus[] = [];

  for (const rawEntry of root.entry) {
    const entry = (rawEntry || {}) as Record<string, unknown>;
    const entryId = String(entry.id || '').slice(0, 120);
    const changes = Array.isArray(entry.changes)
      ? (entry.changes as Record<string, unknown>[])
      : [];

    for (const change of changes) {
      if (change?.field !== 'messages') continue;
      const value = (change.value || {}) as Record<string, unknown>;
      const metadata = (value.metadata || {}) as Record<string, unknown>;
      const phoneNumberId = String(metadata.phone_number_id || '').slice(0, 80);
      const displayPhoneNumber = String(metadata.display_phone_number || '').slice(0, 40);

      // Build wa_id -> profile.name map from contacts[]
      const contactNames = new Map<string, string>();
      if (Array.isArray(value.contacts)) {
        for (const c of value.contacts as Record<string, unknown>[]) {
          const waId = String(c.wa_id || '');
          const profile = (c.profile || {}) as Record<string, unknown>;
          const name = String(profile.name || '').trim().slice(0, 120);
          if (waId && name) contactNames.set(waId, name);
        }
      }

      if (Array.isArray(value.messages)) {
        for (const msg of value.messages as Record<string, unknown>[]) {
          const messageId = String(msg.id || '').slice(0, 160);
          const fromRaw = String(msg.from || '');
          const type = normalizeMessageType(msg.type);
          const timestamp = String(msg.timestamp || '').slice(0, 32);
          const preview = extractMessagePreview(msg, type);

          messages.push({
            kind: 'message',
            dedupeKey: `msg:${messageId || `${phoneNumberId}:${timestamp}`}`,
            entryId,
            phoneNumberId,
            displayPhoneNumber,
            messageId,
            fromMasked: maskPhoneNumber(fromRaw),
            senderName: contactNames.get(fromRaw) || 'WhatsApp Contact',
            type,
            timestamp,
            textPreview: preview.textPreview,
            mediaId: preview.mediaId,
            mimeType: preview.mimeType,
            interactiveId: preview.interactiveId,
            receivedAt,
          });
        }
      }

      if (Array.isArray(value.statuses)) {
        for (const st of value.statuses as Record<string, unknown>[]) {
          const messageId = String(st.id || '').slice(0, 160);
          const status = normalizeStatusState(st.status);
          const timestamp = String(st.timestamp || '').slice(0, 32);
          const conversation = (st.conversation || {}) as Record<string, unknown>;
          const pricing = (st.pricing || {}) as Record<string, unknown>;
          const firstError =
            Array.isArray(st.errors) && st.errors.length > 0
              ? ((st.errors[0] || {}) as Record<string, unknown>)
              : null;

          statuses.push({
            kind: 'status',
            dedupeKey: `st:${messageId}:${status}:${timestamp}`,
            entryId,
            phoneNumberId,
            messageId,
            recipientMasked: maskPhoneNumber(st.recipient_id),
            status,
            timestamp,
            conversationId: conversation.id ? String(conversation.id).slice(0, 120) : undefined,
            pricingCategory: pricing.category ? String(pricing.category).slice(0, 60) : undefined,
            errorCode: typeof firstError?.code === 'number' ? firstError.code : undefined,
            errorTitle: firstError?.title ? String(firstError.title).slice(0, 160) : undefined,
            receivedAt,
          });
        }
      }
    }
  }

  const events: ParsedWhatsAppEvent[] = [...messages, ...statuses];

  return {
    validObject: true,
    messagesReceived: messages.length,
    statusesReceived: statuses.length,
    messages,
    statuses,
    events,
  };
}

/**
 * Bounded in-memory event & deduplication store for WhatsApp Cloud API webhooks.
 * Meta guarantees at-least-once delivery; deduplication ensures retried deliveries
 * are acknowledged with HTTP 200 without being double-processed.
 */
export class WhatsAppWebhookEventStore {
  private readonly seenKeys = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly recentEvents: ParsedWhatsAppEvent[] = [];
  private readonly maxSeenKeys: number;
  private readonly maxRecentEvents: number;

  constructor(maxSeenKeys = 500, maxRecentEvents = 100) {
    this.maxSeenKeys = maxSeenKeys;
    this.maxRecentEvents = maxRecentEvents;
  }

  ingest(events: ParsedWhatsAppEvent[]): { accepted: ParsedWhatsAppEvent[]; duplicatesSkipped: number } {
    const accepted: ParsedWhatsAppEvent[] = [];
    let duplicatesSkipped = 0;

    for (const evt of events) {
      if (this.seenKeys.has(evt.dedupeKey)) {
        duplicatesSkipped += 1;
        continue;
      }

      this.seenKeys.add(evt.dedupeKey);
      this.seenOrder.push(evt.dedupeKey);
      if (this.seenOrder.length > this.maxSeenKeys) {
        const evicted = this.seenOrder.shift();
        if (evicted) this.seenKeys.delete(evicted);
      }

      this.recentEvents.unshift(evt);
      if (this.recentEvents.length > this.maxRecentEvents) {
        this.recentEvents.pop();
      }
      accepted.push(evt);
    }

    return { accepted, duplicatesSkipped };
  }

  listRecent(limit = 50): ParsedWhatsAppEvent[] {
    return this.recentEvents.slice(0, Math.max(1, Math.min(limit, this.maxRecentEvents)));
  }

  getStats(): { storedEvents: number; trackedDedupeKeys: number } {
    return {
      storedEvents: this.recentEvents.length,
      trackedDedupeKeys: this.seenKeys.size,
    };
  }
}

// ============================================================================
// 3. SSRF IP/URL Guards & Explicit CORS Origin Allowlist
// ============================================================================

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
    if (a === 169 && b === 254) return true; // Cloud link-local metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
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
  const origins = new Set<string>();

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
