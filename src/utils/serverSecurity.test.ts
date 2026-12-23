import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSecurityHeaders,
  createRateLimiter,
  estimateBase64Bytes,
  mapSafeApiError,
  RequestTimeoutError,
  sanitizeCategory,
  sanitizeDifficulty,
  sanitizeText,
  sanitizeTimeOfDay,
  validateProofFrames,
  withTimeout,
} from './serverSecurity';

const SAMPLE_JPEG_DATA_URL = `data:image/jpeg;base64,${'ABCD'.repeat(32)}`;

describe('createRateLimiter', () => {
  it('allows requests up to the limit and blocks excess requests with retryAfter', () => {
    const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2 });
    const t0 = 1_000_000;

    assert.equal(limiter.check('1.2.3.4', t0).allowed, true);
    assert.equal(limiter.check('1.2.3.4', t0 + 1000).allowed, true);

    const blocked = limiter.check('1.2.3.4', t0 + 2000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    // Different IP stays independent
    assert.equal(limiter.check('5.6.7.8', t0 + 2000).allowed, true);

    // After window slides past t0, allowed again
    assert.equal(limiter.check('1.2.3.4', t0 + 10_500).allowed, true);
  });
});

describe('sanitizers', () => {
  it('strips control characters and enforces max length', () => {
    assert.equal(sanitizeText('Pushups\u0000\u0007\n  test', 12), 'Pushups test');
    assert.equal(sanitizeText(12345, 10), '');
  });

  it('enforces strict allowlists for category, difficulty, and timeOfDay', () => {
    assert.equal(sanitizeCategory('Fitness'), 'Fitness');
    assert.equal(sanitizeCategory('DROP TABLE'), 'Custom');
    assert.equal(sanitizeDifficulty('Hard'), 'Hard');
    assert.equal(sanitizeDifficulty('Extreme'), 'Medium');
    assert.equal(sanitizeTimeOfDay('NIGHT'), 'night');
    assert.equal(sanitizeTimeOfDay('midnight'), '');
  });
});

describe('validateProofFrames', () => {
  it('accepts valid image/jpeg base64 frames and normalizes image/jpg', () => {
    const result = validateProofFrames([
      SAMPLE_JPEG_DATA_URL,
      `data:image/jpg;base64,${'EFGH'.repeat(24)}`,
    ]);
    assert.equal(result.error, undefined);
    assert.equal(result.frames.length, 2);
    assert.equal(result.frames[0].mime_type, 'image/jpeg');
    assert.equal(result.frames[1].mime_type, 'image/jpeg');
    assert.ok(result.frames[0].byteLength > 0);
  });

  it('rejects non-image MIME types, malformed base64, and empty arrays', () => {
    assert.ok(validateProofFrames([]).error);
    assert.ok(validateProofFrames(['data:image/svg+xml;base64,PHN2Zz4=']).error);
    assert.ok(validateProofFrames(['data:text/html;base64,PHNjcmlwdD4=']).error);
    assert.ok(validateProofFrames(['data:image/jpeg;base64,not!!valid']).error);
  });

  it('rejects oversized single frames cleanly', () => {
    const huge = `data:image/jpeg;base64,${'AAAA'.repeat(220_000)}`;
    const result = validateProofFrames([huge]);
    assert.ok(result.error);
    assert.equal(result.frames.length, 0);
  });

  it('estimates base64 decoded byte lengths accurately', () => {
    assert.equal(estimateBase64Bytes('AAAA'), 3);
    assert.equal(estimateBase64Bytes('AAA='), 2);
    assert.equal(estimateBase64Bytes('AA=='), 1);
  });
});

describe('withTimeout and mapSafeApiError', () => {
  it('rejects hung promises with RequestTimeoutError and maps to 504', async () => {
    await assert.rejects(
      () => withTimeout(new Promise(() => {}), 25),
      (err: unknown) => err instanceof RequestTimeoutError
    );

    const mapped = mapSafeApiError(new RequestTimeoutError(), 'verify');
    assert.equal(mapped.status, 504);
    assert.ok(!mapped.message.includes('stack'));
  });

  it('never leaks upstream provider error strings or secrets', () => {
    const mapped = mapSafeApiError(
      { status: 500, message: 'Internal Google key AIzaSecret leaked https://internal.corp' },
      'coach'
    );
    assert.equal(mapped.status, 502);
    assert.ok(!mapped.message.includes('AIzaSecret'));
    assert.ok(!mapped.message.includes('internal.corp'));
  });
});

describe('buildSecurityHeaders', () => {
  it('sets CSP, nosniff, Referrer-Policy, Permissions-Policy and omits X-Frame-Options', () => {
    const prod = buildSecurityHeaders(true);
    assert.equal(prod['X-Content-Type-Options'], 'nosniff');
    assert.equal(prod['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.equal(prod['Permissions-Policy'], 'camera=(self), microphone=(), geolocation=()');
    assert.ok(prod['Content-Security-Policy'].includes("object-src 'none'"));
    assert.ok(prod['Content-Security-Policy'].includes("script-src 'self'"));
    assert.ok(!prod['Content-Security-Policy'].includes("'unsafe-inline' ;"));
    assert.equal(prod['X-Frame-Options'], undefined);
    assert.ok(prod['Strict-Transport-Security']);

    const dev = buildSecurityHeaders(false);
    assert.ok(dev['Content-Security-Policy'].includes('ws: wss:'));
    assert.equal(dev['Strict-Transport-Security'], undefined);
  });
});
