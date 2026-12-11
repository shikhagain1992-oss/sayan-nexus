import express, { type Request, type RequestHandler, type Response, Router } from 'express';
import {
  parseWhatsAppWebhookEvents,
  verifyMetaWebhookSignature,
  verifyWhatsAppSubscription,
  WhatsAppWebhookEventStore,
  type ParsedWhatsAppMessage,
  type ParsedWhatsAppStatus,
} from '../src/utils/whatsappWebhook.ts';

export interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

export interface WhatsAppWebhookRouterOptions {
  /** Middleware enforcing authenticated portal access on admin-only event inspection routes. */
  requirePortalAuth: RequestHandler;
  /** Optional custom callback invoked for each deduplicated incoming WhatsApp message. */
  onMessage?: (message: ParsedWhatsAppMessage) => void | Promise<void>;
  /** Optional custom callback invoked for each deduplicated WhatsApp delivery status update. */
  onStatus?: (status: ParsedWhatsAppStatus) => void | Promise<void>;
  /** Optional shared event store (useful in tests). */
  eventStore?: WhatsAppWebhookEventStore;
}

/**
 * Modular Express router implementing the complete Meta WhatsApp Business Cloud API webhook:
 * - GET  /            -> Meta subscription challenge verification (WHATSAPP_VERIFY_TOKEN)
 * - POST /            -> Raw-body X-Hub-Signature-256 HMAC validation (WHATSAPP_APP_SECRET),
 *                        message & status parsing, idempotent deduplication, Meta-compliant HTTP status
 * - GET  /events      -> Authenticated portal inspection of recent received webhook events
 */
export function createWhatsAppWebhookRouter(options: WhatsAppWebhookRouterOptions): Router {
  const router = Router();
  const store = options.eventStore ?? new WhatsAppWebhookEventStore(500, 100);

  // Ensure rawBody is always captured even if this router is mounted standalone
  const ensureJsonWithRawBody: RequestHandler = (req, res, next) => {
    const rawReq = req as RawBodyRequest;
    if (rawReq.rawBody !== undefined) {
      next();
      return;
    }
    express.json({
      limit: '1mb',
      verify: (innerReq, _res, buf) => {
        (innerReq as RawBodyRequest).rawBody = Buffer.from(buf);
      },
    })(req, res, next);
  };

  // -------------------------------------------------------------------------
  // 1. GET Webhook Verification Endpoint (Meta Challenge Handshake)
  // -------------------------------------------------------------------------
  router.get('/', (req: Request, res: Response) => {
    const result = verifyWhatsAppSubscription({
      mode: typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined,
      token: typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : undefined,
      challenge: typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined,
      expectedToken: process.env.WHATSAPP_VERIFY_TOKEN,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    // Meta requires the exact hub.challenge echoed as plain text with HTTP 200
    res.status(200).type('text/plain').send(result.challenge);
  });

  // -------------------------------------------------------------------------
  // 2. POST Webhook Notification Endpoint (Incoming Messages & Status Updates)
  // -------------------------------------------------------------------------
  router.post('/', ensureJsonWithRawBody, async (req: RawBodyRequest, res: Response) => {
    const signatureCheck = verifyMetaWebhookSignature({
      rawBody: req.rawBody,
      signatureHeader:
        typeof req.headers['x-hub-signature-256'] === 'string'
          ? req.headers['x-hub-signature-256']
          : undefined,
      appSecret: process.env.WHATSAPP_APP_SECRET,
    });

    if (!signatureCheck.ok) {
      res.status(signatureCheck.status).json({ error: signatureCheck.error });
      return;
    }

    const parsed = parseWhatsAppWebhookEvents(req.body);
    if (!parsed.validObject) {
      // Meta's official WhatsApp Cloud API specification expects 404 for non-WABA webhook objects
      res.status(404).json({ error: 'Not a WhatsApp Business Account webhook payload.' });
      return;
    }

    const { accepted, duplicatesSkipped } = store.ingest(parsed.events);

    const acceptedMessages = accepted.filter((e): e is ParsedWhatsAppMessage => e.kind === 'message');
    const acceptedStatuses = accepted.filter((e): e is ParsedWhatsAppStatus => e.kind === 'status');

    for (const msg of acceptedMessages) {
      console.info(
        `[WhatsApp Webhook] Incoming ${msg.type} message (${msg.messageId || 'no-id'}) from ${msg.fromMasked} on phone_number_id=${msg.phoneNumberId}`
      );
      if (options.onMessage) {
        try {
          await options.onMessage(msg);
        } catch (err) {
          console.error('[WhatsApp Webhook] Message handler error:', err instanceof Error ? err.message : err);
        }
      }
    }

    for (const st of acceptedStatuses) {
      const errNote = st.errorCode ? ` error=${st.errorCode} (${st.errorTitle || 'delivery_error'})` : '';
      console.info(
        `[WhatsApp Webhook] Status update ${st.status} for message (${st.messageId || 'no-id'}) to ${st.recipientMasked}${errNote}`
      );
      if (options.onStatus) {
        try {
          await options.onStatus(st);
        } catch (err) {
          console.error('[WhatsApp Webhook] Status handler error:', err instanceof Error ? err.message : err);
        }
      }
    }

    // Respond quickly with HTTP 200 so Meta does not retry the delivery
    res.status(200).json({
      status: 'EVENT_RECEIVED',
      messagesProcessed: acceptedMessages.length,
      statusesProcessed: acceptedStatuses.length,
      duplicatesSkipped,
    });
  });

  // -------------------------------------------------------------------------
  // 3. Authenticated Recent Events Endpoint (Portal Owner Only)
  // -------------------------------------------------------------------------
  router.get('/events', options.requirePortalAuth, (req: Request, res: Response) => {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 50;
    const stats = store.getStats();

    res.json({
      configured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET),
      outboundConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
      stats,
      events: store.listRecent(limit),
    });
  });

  return router;
}
