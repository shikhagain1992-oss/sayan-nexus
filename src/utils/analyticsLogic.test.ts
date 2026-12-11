import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVirtualPagePath,
  normalizeGaMeasurementId,
  resolveGaMeasurementId,
  sanitizeAnalyticsEventName,
  sanitizeAnalyticsParams,
} from './analyticsLogic';

test('normalizeGaMeasurementId accepts valid GA4 IDs and rejects placeholders or XSS strings', () => {
  assert.equal(normalizeGaMeasurementId('G-9XYZ12AB34'), 'G-9XYZ12AB34');
  assert.equal(normalizeGaMeasurementId('  g-abc123def  '), 'G-ABC123DEF');

  assert.equal(normalizeGaMeasurementId(''), null);
  assert.equal(normalizeGaMeasurementId('G-XXXXXXXXXX'), null);
  assert.equal(normalizeGaMeasurementId('UA-123456-1'), null);
  assert.equal(normalizeGaMeasurementId('G-123"><script>alert(1)</script>'), null);
  assert.equal(normalizeGaMeasurementId(null), null);
});

test('resolveGaMeasurementId picks first valid ID across env, firebase, and backend candidates', () => {
  assert.equal(resolveGaMeasurementId('', 'G-XXXXXXXXXX', 'g-live987654'), 'G-LIVE987654');
  assert.equal(resolveGaMeasurementId('G-FIRST12345', 'G-SECOND9999'), 'G-FIRST12345');
  assert.equal(resolveGaMeasurementId(undefined, '', 'invalid'), null);
});

test('sanitizeAnalyticsEventName and sanitizeAnalyticsParams produce clean GA4 payloads', () => {
  assert.equal(sanitizeAnalyticsEventName('Contact Form Submit!'), 'contact_form_submit');
  assert.equal(sanitizeAnalyticsEventName('123invalid'), null);

  const params = sanitizeAnalyticsParams({
    project_name: '  NexChat Pro  ',
    itemCount: 4,
    isLive: true,
    badNaN: Number.NaN,
    nested: { ignored: true },
  });
  assert.deepEqual(params, {
    project_name: 'NexChat Pro',
    itemcount: 4,
    islive: true,
  });
});

test('buildVirtualPagePath produces clean virtual paths for portfolio and portal views', () => {
  assert.equal(buildVirtualPagePath('portfolio', '#home'), '/');
  assert.equal(buildVirtualPagePath('portfolio', '#projects'), '/#projects');
  assert.equal(buildVirtualPagePath('portal_login'), '/portal/login');
  assert.equal(buildVirtualPagePath('portal', 'integrations'), '/portal/integrations');
});
