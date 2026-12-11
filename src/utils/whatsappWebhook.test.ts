import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  isPrivateOrReservedIp,
  isSafePublicUrl,
  parseAllowedOrigins,
  parseWhatsAppWebhookEvents,
  verifyMetaWebhookSignature,
  verifyWhatsAppSubscription,
} from './whatsappWebhook';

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

test('WhatsApp payload parser safely extracts message and status counts', () => {
  const sample = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_1',
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: '100200300' },
              messages: [{ id: 'wamid.1', type: 'text', timestamp: '1700000000' }],
              statuses: [{ id: 'wamid.2', status: 'delivered', timestamp: '1700000001' }],
            },
          },
        ],
      },
    ],
  };

  const parsed = parseWhatsAppWebhookEvents(sample);
  assert.equal(parsed.validObject, true);
  assert.equal(parsed.messagesReceived, 1);
  assert.equal(parsed.statusesReceived, 1);
  assert.equal(parsed.events.length, 2);

  const invalid = parseWhatsAppWebhookEvents({ object: 'page' });
  assert.equal(invalid.validObject, false);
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

test('CORS origin allowlist never accepts wildcard and honors GitHub Pages origin', () => {
  const prodOrigins = parseAllowedOrigins({
    allowedOriginsEnv: '*, https://custom.example.com',
    appUrlEnv: 'MY_APP_URL',
    isProd: true,
  });
  assert.equal(prodOrigins.has('*'), false);
  assert.equal(prodOrigins.has('https://shikhagain1992-oss.github.io'), true);
  assert.equal(prodOrigins.has('https://custom.example.com'), true);
  assert.equal(prodOrigins.has('http://localhost:3000'), false);
});
