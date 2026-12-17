import { describe, it, expect, vi, afterEach } from 'vitest';
import { SessionResource } from '../src/resources/SessionResource';
import { ValidationError } from '../src/errors';

const resource = new SessionResource('merchant_test', 'https://api.example.com', 'sp_api_test');
const validParams = {
  amountCents: 1990,
  platformOrderId: 'o1',
  payId: 'm@x.com',
  merchantName: 'X',
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('SessionResource.create — validation (no network)', () => {
  it('accepts an integer cents amount', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    ) as never;
    await expect(
      resource.create({ ...validParams, amountCents: 1990 })
    ).resolves.toBeDefined();
  });

  it('rejects a float dollar amount', async () => {
    await expect(
      resource.create({ ...validParams, amountCents: 19.90 })
    ).rejects.toThrow(/must be an integer/);
  });

  it('rejects zero amount', async () => {
    await expect(
      resource.create({ ...validParams, amountCents: 0 })
    ).rejects.toThrow(/greater than 0/);
  });

  it('rejects negative amount', async () => {
    await expect(
      resource.create({ ...validParams, amountCents: -5 })
    ).rejects.toThrow(/greater than 0/);
  });

  it('rejects amount above $1,000,000', async () => {
    await expect(
      resource.create({ ...validParams, amountCents: 100_000_001 })
    ).rejects.toThrow(/per-session limit/);
  });

  it('rejects non-AUD currency', async () => {
    await expect(
      resource.create({ ...validParams, currency: 'USD' })
    ).rejects.toThrow(/AUD/);
  });

  it('rejects empty platformOrderId', async () => {
    await expect(
      resource.create({ ...validParams, platformOrderId: '' })
    ).rejects.toThrow(/platformOrderId/);
  });

  it('rejects invalid source', async () => {
    await expect(
      resource.create({ ...validParams, source: 'tiktok' })
    ).rejects.toThrow(/Invalid source/);
  });

  it('accepts source: shop-app (first-party merchant)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    ) as never;
    await expect(
      resource.create({ ...validParams, source: 'shop-app' })
    ).resolves.toBeDefined();
  });
});

describe('SessionResource.create — idempotency', () => {
  it('auto-generates an Idempotency-Key when none is supplied', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create(validParams);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it('honours a caller-supplied Idempotency-Key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create({ ...validParams, idempotencyKey: 'my-explicit-key' });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('my-explicit-key');

    const body = JSON.parse(init.body as string);
    expect(body.idempotencyKey).toBe('my-explicit-key');
  });
});

describe('SessionResource.retrieve', () => {
  it('rejects session ID without SP_SESS_ prefix', async () => {
    await expect(resource.retrieve('not_valid')).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('SessionResource — version + SDK headers', () => {
  it('sends Scanpay-Version + X-Scanpay-Sdk on create', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create(validParams);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['Scanpay-Version']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(headers['X-Scanpay-Sdk']).toMatch(/^scanandpay-node\/\d+\.\d+\.\d+$/);
  });

  it('sends Scanpay-Version + X-Scanpay-Sdk on retrieve', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.retrieve('SP_SESS_abc');

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['Scanpay-Version']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(headers['X-Scanpay-Sdk']).toMatch(/^scanandpay-node\/\d+\.\d+\.\d+$/);
  });
});

describe('SessionResource.create — metadata', () => {
  it('omits metadata key from body when not provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create(validParams);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect('metadata' in body).toBe(false);
  });

  it('forwards metadata in the request body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create({
      ...validParams,
      metadata: { customer_id: 'cus_42', cart: 'cart_99' },
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body.metadata).toEqual({ customer_id: 'cus_42', cart: 'cart_99' });
  });

  it('rejects metadata with more than 50 keys', async () => {
    const big: Record<string, string> = {};
    for (let i = 0; i < 51; i++) big[`k${i}`] = 'v';
    await expect(
      resource.create({ ...validParams, metadata: big })
    ).rejects.toThrow(/50 keys/);
  });

  it('rejects metadata value longer than 500 chars', async () => {
    await expect(
      resource.create({
        ...validParams,
        metadata: { note: 'x'.repeat(501) },
      })
    ).rejects.toThrow(/500 chars/);
  });

  it('rejects metadata key longer than 500 chars', async () => {
    await expect(
      resource.create({
        ...validParams,
        metadata: { ['k'.repeat(501)]: 'v' },
      })
    ).rejects.toThrow(/500 chars/);
  });

  it('rejects non-string metadata value', async () => {
    await expect(
      resource.create({
        ...validParams,
        metadata: { count: 42 as unknown as string },
      })
    ).rejects.toThrow(/must be a string/);
  });
});

describe('SessionResource.create — payId / merchantName', () => {
  it('creates a session when payId and merchantName are omitted', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    const { payId, merchantName, ...withoutOptional } = validParams;
    await expect(resource.create(withoutOptional)).resolves.toBeDefined();

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect('payId' in body).toBe(false);
    expect('merchantName' in body).toBe(false);
  });

  it('does not forward payId in the request body even when given', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 })
    );
    globalThis.fetch = fetchMock as never;

    await resource.create(validParams);

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect('payId' in body).toBe(false);
    expect(body.merchantName).toBe(validParams.merchantName);
  });
});

describe('SessionResource — reference normalisation', () => {
  it.each([
    ['null', { sessionId: 'SP_SESS_xyz', status: 'WAITING', amountCents: 1990, reference: null }],
    ['missing', { sessionId: 'SP_SESS_xyz', status: 'WAITING', amountCents: 1990 }],
  ])('normalises %s reference to empty string on create without touching other fields', async (_label, payload) => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 })
    ) as never;

    const session = await resource.create(validParams);
    expect(session.reference).toBe('');
    expect(session.sessionId).toBe('SP_SESS_xyz');
    expect(session.status).toBe('WAITING');
    expect(session.amountCents).toBe(1990);
  });

  it.each([
    ['null', { sessionId: 'SP_SESS_xyz', status: 'PAID', amountCents: 1990, reference: null }],
    ['missing', { sessionId: 'SP_SESS_xyz', status: 'PAID', amountCents: 1990 }],
  ])('normalises %s reference to empty string on retrieve without touching other fields', async (_label, payload) => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), { status: 200 })
    ) as never;

    const session = await resource.retrieve('SP_SESS_xyz');
    expect(session.reference).toBe('');
    expect(session.sessionId).toBe('SP_SESS_xyz');
    expect(session.status).toBe('PAID');
    expect(session.amountCents).toBe(1990);
  });
});
