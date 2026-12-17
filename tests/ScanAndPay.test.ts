import { describe, it, expect, vi, afterEach } from 'vitest';
import { ScanAndPay } from '../src/index';
import { ValidationError } from '../src/errors';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ScanAndPay', () => {
  it('rejects empty merchantId', () => {
    expect(() => new ScanAndPay('', 'sp_api_test')).toThrow(ValidationError);
  });

  it('rejects empty apiSecret', () => {
    expect(() => new ScanAndPay('merchant_test', '')).toThrow(ValidationError);
  });

  it('exposes sessions resource', () => {
    const client = new ScanAndPay('merchant_test', 'sp_api_test');
    expect(client.sessions).toBeDefined();
  });

  it('throws when accessing webhooks without secret', () => {
    const client = new ScanAndPay('merchant_test', 'sp_api_test');
    expect(() => client.webhooks).toThrow(ValidationError);
    expect(() => client.webhooks).toThrow(/webhookSecret/);
  });

  it('exposes webhooks when secret provided', () => {
    const client = new ScanAndPay('merchant_test', 'sp_api_test', 'wh_secret');
    expect(client.webhooks).toBeDefined();
  });

  it('rejects an options object passed as the webhook secret and makes no request', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(
      () => new ScanAndPay('merchant_test', 'sp_api_test', { baseUrl: 'https://api.example.dev' } as never)
    ).toThrow(
      new ValidationError(
        'webhookSecret must be text. Pass options as the fourth argument, or pass one credentials object.'
      )
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a custom baseUrl via options', () => {
    const client = new ScanAndPay('m', 's', undefined, { baseUrl: 'https://api.example.dev' });
    expect(client).toBeDefined();
  });

  it('accepts the Business app credential object shape', () => {
    const client = new ScanAndPay({
      merchantId: 'm',
      apiBaseUrl: 'https://api.example.dev',
      apiSecret: 's',
      webhookSecret: 'wh_secret',
    });
    expect(client.sessions).toBeDefined();
    expect(client.webhooks).toBeDefined();
  });

  it('treats webhookSecret: null as absent in both constructor forms', () => {
    const positional = new ScanAndPay('m', 'sp_api_test', null);
    const fromObject = new ScanAndPay({
      merchantId: 'm',
      apiSecret: 'sp_api_test',
      webhookSecret: null,
    });

    expect(() => positional.webhooks).toThrow(ValidationError);
    expect(() => fromObject.webhooks).toThrow(ValidationError);
  });

  it('rejects non-text webhookSecret in object form too', () => {
    expect(
      () => new ScanAndPay({ merchantId: 'm', apiSecret: 'sp_api_test', webhookSecret: 123 as never })
    ).toThrow(
      new ValidationError(
        'webhookSecret must be text. Pass options as the fourth argument, or pass one credentials object.'
      )
    );
  });

  it('trims apiSecret and sends it trimmed in X-Scanpay-Key in both constructor forms', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchMock);

    const positional = new ScanAndPay('m', '  sp_api_trimmed\n');
    await positional.getStatus('SP_SESS_xyz');

    const fromObject = new ScanAndPay({ merchantId: 'm', apiSecret: '\tsp_api_trimmed\r\n' });
    await fromObject.getStatus('SP_SESS_xyz');

    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({
      'X-Scanpay-Key': 'sp_api_trimmed',
    });
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toMatchObject({
      'X-Scanpay-Key': 'sp_api_trimmed',
    });
  });

  it.each([
    ['space', 'sp_api secret_leaked'],
    ['line break', 'sp_api\nsecret_leaked'],
    ['carriage return', 'sp_api\r\nsecret_leaked'],
    ['tab', 'sp_api\tsecret_leaked'],
  ])('rejects apiSecret with an internal %s without quoting the secret', (_label, badSecret) => {
    for (const create of [
      () => new ScanAndPay('m', badSecret),
      () => new ScanAndPay({ merchantId: 'm', apiSecret: badSecret }),
    ]) {
      let caught: unknown;
      try {
        create();
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as Error).message).toBe('apiSecret must not contain spaces or line breaks');
      expect((caught as Error).message).not.toContain('secret_leaked');
    }
  });

  it.each([123, null, undefined, {}])('rejects non-text apiSecret (%j) with apiSecret is required', (badSecret) => {
    for (const create of [
      () => new ScanAndPay('m', badSecret as never),
      () => new ScanAndPay({ merchantId: 'm', apiSecret: badSecret as never }),
    ]) {
      expect(create).toThrow(new ValidationError('apiSecret is required'));
    }
  });

  it.each([
    'api.scanandpay.com.au',
    'ftp://api.scanandpay.com.au',
    'ftp://127.20.30.40',
    'http://128.0.0.1',
    'http://127.0.0.256',
    'http://128.1',
    'http://0x80000001',
    'http://127.0.0.1.example.com',
    'javascript:alert(1)',
    'https://user:pass@api.example.com',
    'https://user@api.example.com',
    'https://:pass@api.example.com',
    '   ',
  ])('rejects invalid baseUrl (%j) without quoting it', (badUrl) => {
    const expected = 'baseUrl must be a full address, for example https://api.scanandpay.com.au';
    for (const create of [
      () => new ScanAndPay('m', 'sp_api_test', undefined, { baseUrl: badUrl }),
      () => new ScanAndPay({ merchantId: 'm', apiSecret: 'sp_api_test', baseUrl: badUrl }),
      () => new ScanAndPay({ merchantId: 'm', apiSecret: 'sp_api_test', apiBaseUrl: badUrl }),
    ]) {
      let caught: unknown;
      try {
        create();
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as Error).message).toBe(expected);
      if (badUrl.trim() && badUrl !== 'api.scanandpay.com.au') {
        expect((caught as Error).message).not.toContain(badUrl);
      }
    }
  });

  it('accepts https and http only on loopback', () => {
    for (const baseUrl of [
      'https://api.scanandpay.com.au', 'http://localhost:9431', 'http://[::1]:9431',
      'http://127.0.0.1:9431', 'http://127.0.0.0', 'http://127.255.255.255:9431',
      'http://127.1:9431',
    ]) {
      expect(new ScanAndPay('m', 'sp_api_test', undefined, { baseUrl })).toBeDefined();
    }
    const expected = 'baseUrl must be a full address, for example https://api.scanandpay.com.au';
    expect(
      () => new ScanAndPay('m', 'sp_api_test', undefined, { baseUrl: 'http://api.scanandpay.com.au' })
    ).toThrow(new ValidationError(expected));
  });

  it('trims valid baseUrl before sending requests', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ sessionId: 'SP_SESS_xyz' }), { status: 200 }))
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new ScanAndPay('m', 'sp_api_test', null, {
      baseUrl: '  https://api.example.dev  ',
    });
    await client.getStatus('SP_SESS_xyz');

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.dev/getPaymentStatus?sessionId=SP_SESS_xyz');
  });
});
