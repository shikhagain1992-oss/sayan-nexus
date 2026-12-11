import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import express from 'express';
import type { AddressInfo } from 'net';
import {
  isPrivateOrReservedIp,
  isSafePublicUrl,
  maskPhoneNumber,
  parseAllowedOrigins,
  parseWhatsAppWebhookEvents,
  verifyMetaWebhookSignature,
  verifyWhatsAppSubscription,
  WhatsAppWebhookEventStore,
} from './whatsappWebhook';
import { createWhatsAppWebhookRouter } from '../../server/whatsappWebhookRouter';

test('WhatsApp GET subscription verification enforces mode, challenge, and constant-time verify token', () => {
  const unconfigured = verifyWhatsAppSubscription({
    mode: 'subscribe',
    token: 'abc',
    challenge: '12345',
    expectedToken: '',
  });
  assert.equal(unconfigured.ok, false);
  assert.equal(unconfigured.status, 503);

  const ok = verifyWhatsAppSubscription({
    mode: 'subscribe',
    token: 'nexus_verify_secret_2026',
    challenge: '987654321',
    expectedToken: 'nexus_verify_secret_2026',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.challenge, '987654321');

  const wrongToken = verifyWhatsAppSubscription({
    mode: 'subscribe',
    token: 'wrong_token',
    challenge: '987654321',
    expectedToken: 'nexus_verify_secret_2026',
  });
  assert.equal(wrongToken.ok, false);
  assert.equal(wrongToken.status, 403);

  const wrongMode = verifyWhatsAppSubscription({
    mode: 'unsubscribe',
    token: 'nexus_verify_secret_2026',
    challenge: '987654321',
    expectedToken: 'nexus_verify_secret_2026',
  });
  assert.equal(wrongMode.ok, false);
  assert.equal(wrongMode.status, 403);
});

test('WhatsApp POST HMAC-SHA256 signature verification validates exact raw bytes and fails closed', () => {
  const appSecret = 'meta_app_secret_test_only';
  const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }), 'utf8');
  const validSig = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;

  assert.equal(
    verifyMetaWebhookSignature({ rawBody, signatureHeader: validSig, appSecret }).ok,
    true
  );

  // Tampered payload must fail with 401
  const tamperedBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [{}] }), 'utf8');
  const tamperedRes = verifyMetaWebhookSignature({
    rawBody: tamperedBody,
    signatureHeader: validSig,
    appSecret,
  });
  assert.equal(tamperedRes.ok, false);
  assert.equal(tamperedRes.status, 401);

  // Missing signature must fail with 401
  const missingSig = verifyMetaWebhookSignature({
    rawBody,
    signatureHeader: undefined,
    appSecret,
  });
  assert.equal(missingSig.ok, false);
  assert.equal(missingSig.status, 401);

  // Unconfigured secret must fail closed with 503
  const missingSecret = verifyMetaWebhookSignature({
    rawBody,
    signatureHeader: validSig,
    appSecret: '',
  });
  assert.equal(missingSecret.ok, false);
  assert.equal(missingSecret.status, 503);
});

test('WhatsApp payload parser handles diverse incoming messages, delivery statuses, errors, and masks phone numbers', () => {
  assert.equal(maskPhoneNumber('919876543210'), '********3210');

  const sample = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: {
                phone_number_id: '100200300',
                display_phone_number: '15551234567',
              },
              contacts: [
                { wa_id: '919876543210', profile: { name: 'Aarav Sharma' } },
              ],
              messages: [
                {
                  id: 'wamid.text1',
                  from: '919876543210',
                  type: 'text',
                  timestamp: '1700000000',
                  text: { body: 'Hello Sayan, need a quote for a web app.' },
                },
                {
                  id: 'wamid.img1',
                  from: '919876543210',
                  type: 'image',
                  timestamp: '1700000002',
                  image: { id: 'media_99', mime_type: 'image/jpeg', caption: 'Wireframe screenshot' },
                },
                {
                  id: 'wamid.btn1',
                  from: '919876543210',
                  type: 'interactive',
                  timestamp: '1700000003',
                  interactive: {
                    type: 'button_reply',
                    button_reply: { id: 'confirm_call', title: 'Confirm Call' },
                  },
                },
              ],
              statuses: [
                {
                  id: 'wamid.out1',
                  recipient_id: '919876543210',
                  status: 'delivered',
                  timestamp: '1700000010',
                  conversation: { id: 'conv_abc' },
                  pricing: { category: 'service' },
                },
                {
                  id: 'wamid.out2',
                  recipient_id: '919876543210',
                  status: 'failed',
                  timestamp: '1700000011',
                  errors: [{ code: 131026, title: 'Message undeliverable' }],
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const parsed = parseWhatsAppWebhookEvents(sample);
  assert.equal(parsed.validObject, true);
  assert.equal(parsed.messagesReceived, 3);
  assert.equal(parsed.statusesReceived, 2);
  assert.equal(parsed.messages[0].senderName, 'Aarav Sharma');
  assert.equal(parsed.messages[0].fromMasked, '********3210');
  assert.equal(parsed.messages[0].textPreview, 'Hello Sayan, need a quote for a web app.');
  assert.equal(parsed.messages[1].mediaId, 'media_99');
  assert.equal(parsed.messages[2].interactiveId, 'confirm_call');
  assert.equal(parsed.statuses[0].conversationId, 'conv_abc');
  assert.equal(parsed.statuses[1].errorCode, 131026);
  assert.equal(parsed.statuses[1].errorTitle, 'Message undeliverable');

  // Deduplication prevents double-processing Meta retries
  const store = new WhatsAppWebhookEventStore();
  const firstIngest = store.ingest(parsed.events);
  assert.equal(firstIngest.accepted.length, 5);
  assert.equal(firstIngest.duplicatesSkipped, 0);

  const retryIngest = store.ingest(parsed.events);
  assert.equal(retryIngest.accepted.length, 0);
  assert.equal(retryIngest.duplicatesSkipped, 5);

  const invalid = parseWhatsAppWebhookEvents({ object: 'page' });
  assert.equal(invalid.validObject, false);
});

test('Express WhatsApp webhook router handles GET verification, signed POST messages/statuses, 401/403/404, and deduplication end-to-end', async () => {
  const prevVerify = process.env.WHATSAPP_VERIFY_TOKEN;
  const prevSecret = process.env.WHATSAPP_APP_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_token_xyz';
  process.env.WHATSAPP_APP_SECRET = 'test_meta_app_secret_xyz';

  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    })
  );

  const seenMessages: string[] = [];
  const seenStatuses: string[] = [];
  app.use(
    '/api/webhooks/whatsapp',
    createWhatsAppWebhookRouter({
      requirePortalAuth: (_req, res) => {
        res.status(401).json({ error: 'Auth required' });
      },
      onMessage: (m) => {
        seenMessages.push(m.messageId);
      },
      onStatus: (s) => {
        seenStatuses.push(`${s.messageId}:${s.status}`);
      },
    })
  );

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api/webhooks/whatsapp`;

  try {
    // 1. Valid GET handshake echoes exact challenge as text/plain
    const okGet = await fetch(
      `${baseUrl}?hub.mode=subscribe&hub.verify_token=test_verify_token_xyz&hub.challenge=CHALLENGE_999`
    );
    assert.equal(okGet.status, 200);
    assert.equal(await okGet.text(), 'CHALLENGE_999');

    // 2. Invalid GET token returns 403
    const badGet = await fetch(
      `${baseUrl}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_999`
    );
    assert.equal(badGet.status, 403);

    // 3. Valid signed POST with message + status returns 200 EVENT_RECEIVED
    const bodyStr = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'WABA_TEST',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '12345' },
                messages: [{ id: 'wamid.live1', from: '911234567890', type: 'text', timestamp: '1700000100', text: { body: 'Ping' } }],
                statuses: [{ id: 'wamid.live2', recipient_id: '911234567890', status: 'read', timestamp: '1700000101' }],
              },
            },
          ],
        },
      ],
    });
    const sig = `sha256=${crypto.createHmac('sha256', 'test_meta_app_secret_xyz').update(Buffer.from(bodyStr)).digest('hex')}`;

    const okPost = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: bodyStr,
    });
    assert.equal(okPost.status, 200);
    const okPostJson = (await okPost.json()) as {
      status: string;
      messagesProcessed: number;
      statusesProcessed: number;
      duplicatesSkipped: number;
    };
    assert.equal(okPostJson.status, 'EVENT_RECEIVED');
    assert.equal(okPostJson.messagesProcessed, 1);
    assert.equal(okPostJson.statusesProcessed, 1);
    assert.equal(okPostJson.duplicatesSkipped, 0);
    assert.deepEqual(seenMessages, ['wamid.live1']);
    assert.deepEqual(seenStatuses, ['wamid.live2:read']);

    // 4. Duplicate Meta retry still returns 200 but skips duplicate processing
    const retryPost = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
      body: bodyStr,
    });
    assert.equal(retryPost.status, 200);
    const retryJson = (await retryPost.json()) as { duplicatesSkipped: number };
    assert.equal(retryJson.duplicatesSkipped, 2);

    // 5. Invalid signature returns 401
    const badSigPost = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) },
      body: bodyStr,
    });
    assert.equal(badSigPost.status, 401);

    // 6. Validly signed non-WhatsApp object returns 404 per Meta spec
    const nonWabaBody = JSON.stringify({ object: 'instagram', entry: [] });
    const nonWabaSig = `sha256=${crypto.createHmac('sha256', 'test_meta_app_secret_xyz').update(Buffer.from(nonWabaBody)).digest('hex')}`;
    const nonWabaRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': nonWabaSig },
      body: nonWabaBody,
    });
    assert.equal(nonWabaRes.status, 404);

    // 7. Unauthenticated GET /events is protected (401)
    const unauthEvents = await fetch(`${baseUrl}/events`);
    assert.equal(unauthEvents.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevVerify === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN;
    else process.env.WHATSAPP_VERIFY_TOKEN = prevVerify;
    if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
    else process.env.WHATSAPP_APP_SECRET = prevSecret;
  }
});

test('SSRF guards block loopback, metadata, RFC1918, IPv6 private, and unsafe schemes', () => {
  assert.equal(isSafePublicUrl('https://github.com/shikhagain1992-oss/sayan-nexus'), true);
  assert.equal(isSafePublicUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicUrl('http://127.0.0.1:3000/api/health'), false);
  assert.equal(isSafePublicUrl('http://localhost:3000'), false);
  assert.equal(isSafePublicUrl('http://[::1]/'), false);
  assert.equal(isSafePublicUrl('http://[::ffff:127.0.0.1]/'), false);
  assert.equal(isSafePublicUrl('http://10.0.0.5/internal'), false);
  assert.equal(isSafePublicUrl('http://192.168.1.1/admin'), false);
  assert.equal(isSafePublicUrl('http://172.16.0.2/'), false);
  assert.equal(isSafePublicUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicUrl('file:///etc/passwd'), false);

  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:10.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('CORS origin allowlist never accepts wildcard and uses environment-configured origins', () => {
  const prodOrigins = parseAllowedOrigins({
    allowedOriginsEnv: '*, https://frontend.example.com',
    appUrlEnv: 'MY_APP_URL',
    isProd: true,
  });
  assert.equal(prodOrigins.has('*'), false);
  assert.equal(prodOrigins.has('https://frontend.example.com'), true);
  assert.equal(prodOrigins.has('http://localhost:3000'), false);
});
