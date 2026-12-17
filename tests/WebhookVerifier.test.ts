import { describe, it, expect, vi, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { WebhookVerifier } from '../src/webhook';
import { WebhookSignatureError } from '../src/errors';

const SECRET = 'test_webhook_secret_with_enough_entropy';

function sign(body: string): string {
  return crypto.createHmac('sha256', SECRET).update(body).digest('hex');
}

function canonicalBody(nonce = 'unique_nonce_1'): string {
  return JSON.stringify({
    order_id: 'order_456',
    payment_session_id: 'SP_SESS_abc123',
    status: 'confirmed',
    amount: 19.90,
    currency: 'AUD',
    tx_id: 'bank_ref_789',
    timestamp: Math.floor(Date.now() / 1000),
    nonce,
  });
}

function signedBody(overrides: Record<string, unknown>): string {
  const payload: Record<string, unknown> = {
    order_id: 'order_456',
    payment_session_id: 'SP_SESS_abc123',
    status: 'confirmed',
    amount: 19.90,
    currency: 'AUD',
    tx_id: 'bank_ref_789',
    timestamp: Math.floor(Date.now() / 1000),
    nonce: 'nonce_type_check',
    ...overrides,
  };
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) delete payload[key];
  }
  return JSON.stringify(payload);
}

describe('WebhookVerifier', () => {
  it('rejects empty webhookSecret', () => {
    expect(() => new WebhookVerifier('')).toThrow(WebhookSignatureError);
  });

  it('accepts valid signature', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = canonicalBody();
    const event = verifier.verify(sign(body), body);

    expect(event.order_id).toBe('order_456');
    expect(event.status).toBe('confirmed');
    expect(event.amount).toBe(19.90);
  });

  it.each([{ reference: 'P_9JZGH5XK208H-2' }, {}])('accepts a signed event with fields %j', (fields) => {
    const body = JSON.stringify({ ...JSON.parse(canonicalBody()), ...fields });
    const event = new WebhookVerifier(SECRET).verify(sign(body), body);

    expect(event.reference).toBe(fields.reference);
    expect(event.tx_id).toBe('bank_ref_789');
  });

  it('rejects tampered body', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = canonicalBody();
    const sig = sign(body);
    const tampered = body.replace('order_456', 'order_999');

    expect(() => verifier.verify(sig, tampered)).toThrow(WebhookSignatureError);
  });

  it('rejects wrong secret', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = canonicalBody();
    const wrongSig = crypto.createHmac('sha256', 'wrong').update(body).digest('hex');

    expect(() => verifier.verify(wrongSig, body)).toThrow(WebhookSignatureError);
  });

  it.each([
    ['null', 'null'],
    ['number', '42'],
    ['text', '"hello"'],
    ['list', '[1, 2, 3]'],
  ])('rejects a signed JSON %s body with WebhookSignatureError', (_label, body) => {
    const verifier = new WebhookVerifier(SECRET);
    expect(() => verifier.verify(sign(body), body)).toThrow(
      new WebhookSignatureError('Webhook body is not a JSON object')
    );
  });

  it('rejects missing signature', () => {
    const verifier = new WebhookVerifier(SECRET);
    expect(() => verifier.verify('', canonicalBody())).toThrow(/Missing signature or body/);
  });

  it('rejects missing body', () => {
    const verifier = new WebhookVerifier(SECRET);
    expect(() => verifier.verify('abc', '')).toThrow(/Missing signature or body/);
  });

  it.each([
    ['missing', { timestamp: undefined }],
    ['text', { timestamp: String(Math.floor(Date.now() / 1000)) }],
    ['not a number', { timestamp: {} }],
    ['a fraction', { timestamp: Math.floor(Date.now() / 1000) + 0.4 }],
  ])('rejects a signed notice whose timestamp is %s', (_label, overrides) => {
    const body = signedBody(overrides);
    expect(() => new WebhookVerifier(SECRET).verify(sign(body), body)).toThrow(WebhookSignatureError);
  });

  it.each([
    ['missing', { nonce: undefined }],
    ['empty', { nonce: '' }],
  ])('rejects a signed notice whose nonce is %s', (_label, overrides) => {
    const body = signedBody(overrides);
    expect(() => new WebhookVerifier(SECRET).verify(sign(body), body)).toThrow(WebhookSignatureError);
  });

  it('rejects stale timestamp', () => {
    // Freeze system time so the 120s skew check is deterministic and not
    // sensitive to CI jitter between body construction and verifier.verify().
    vi.useFakeTimers();
    try {
      const now = new Date('2026-05-06T00:00:00Z');
      vi.setSystemTime(now);
      const verifier = new WebhookVerifier(SECRET);
      const body = JSON.stringify({
        order_id: 'o', payment_session_id: 's', status: 'confirmed',
        amount: 1, currency: 'AUD', tx_id: 't',
        timestamp: Math.floor(now.getTime() / 1000) - 120,
        nonce: 'stale',
      });
      expect(() => verifier.verify(sign(body), body)).toThrow(/Timestamp skew/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects replayed nonce', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = canonicalBody('replay_nonce');
    const sig = sign(body);

    verifier.verify(sig, body);
    expect(() => verifier.verify(sig, body)).toThrow(/Replayed nonce/);
  });

  it('accepts different nonces', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body1 = canonicalBody('nonce_a');
    const body2 = canonicalBody('nonce_b');

    verifier.verify(sign(body1), body1);
    const event = verifier.verify(sign(body2), body2);
    expect(event.nonce).toBe('nonce_b');
  });

  it('exposes metadata when present in payload', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = JSON.stringify({
      order_id: 'order_456',
      payment_session_id: 'SP_SESS_abc123',
      status: 'confirmed',
      amount: 19.90,
      currency: 'AUD',
      tx_id: 'bank_ref_789',
      timestamp: Math.floor(Date.now() / 1000),
      nonce: 'meta_nonce',
      metadata: { customer_id: 'cus_42', cart: 'cart_99' },
    });
    const event = verifier.verify(sign(body), body);
    expect(event.metadata).toEqual({ customer_id: 'cus_42', cart: 'cart_99' });
  });

  it('returns undefined metadata when payload omits it', () => {
    const verifier = new WebhookVerifier(SECRET);
    const body = canonicalBody('no_meta_nonce');
    const event = verifier.verify(sign(body), body);
    expect(event.metadata).toBeUndefined();
  });
});
