import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createServer, type RequestListener, type Server } from 'node:http';
import { ApiError, AuthenticationError, IdempotencyError, NetworkError } from '../src/errors';
import { decodeJsonOrThrow, requestWithRetry } from '../src/transport';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('requestWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it('returns the response on first 2xx', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { ok: true })) as never;
    const res = await requestWithRetry('https://example.com', { method: 'GET' });
    expect(res.status).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('retries on 503 and eventually succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(503, { error: 'busy' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    globalThis.fetch = fetchMock as never;

    const res = await requestWithRetry('https://example.com', { method: 'GET' }, { baseMs: 1 });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws ApiError after exhausting retries on 5xx', async () => {
    // mockImplementation (not mockResolvedValue) so each retry gets a fresh
    // Response — the body stream is single-use per JS spec.
    globalThis.fetch = vi.fn(() =>
      Promise.resolve(jsonResponse(502, { error: 'gateway' }))
    ) as never;
    await expect(
      requestWithRetry('https://example.com', { method: 'GET' }, { retries: 2, baseMs: 1 })
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('keeps the status address and underlying failure out of network errors', async () => {
    const sessionId = 'SP_SESS_querysecret';
    globalThis.fetch = vi.fn().mockRejectedValue(new Error(`fetch failed?sessionId=${sessionId}`)) as never;
    const url = `https://api.example/getPaymentStatus?sessionId=${sessionId}`;

    const error = await requestWithRetry(url, { method: 'GET' }, { retries: 0 }).catch((err) => err);

    expect(error).toBeInstanceOf(NetworkError);
    expect(error.message).toBe('The API request failed.');
    expect((error as { cause?: unknown }).cause).toBeUndefined();
  });

  it.each([Object.create(null), Symbol('fixture'), new Error('fixture')])(
    'keeps arbitrary fetch rejections out of network errors',
    async (reason: unknown) => {
      globalThis.fetch = vi.fn().mockRejectedValue(reason) as never;

      const error = await requestWithRetry('https://api.example/ping', { method: 'GET' }, { retries: 0 }).catch((err) => err);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error.message).toBe('The API request failed.');
      expect(error.cause).toBeUndefined();
    }
  );

  it('does not fetch when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    globalThis.fetch = fetchMock as never;

    await expect(requestWithRetry('https://example.com', { signal: controller.signal }))
      .rejects.toBeInstanceOf(NetworkError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks the caller signal again after retry backoff', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => {
        setTimeout(() => controller.abort(), 1);
        return Promise.resolve(jsonResponse(503, {}));
      })
      .mockResolvedValueOnce(jsonResponse(200, {}));
    globalThis.fetch = fetchMock as never;

    await expect(requestWithRetry('https://example.com', { signal: controller.signal }, { baseMs: 25 }))
      .rejects.toBeInstanceOf(NetworkError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('forwards a caller abort to the in-flight fetch', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_url: string, init: RequestInit) => {
      controller.abort();
      return init.signal?.aborted
        ? Promise.reject(init.signal.reason)
        : Promise.resolve(jsonResponse(200, {}));
    });
    globalThis.fetch = fetchMock as never;

    await expect(requestWithRetry('https://example.com', { signal: controller.signal }))
      .rejects.toBeInstanceOf(NetworkError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a redirect without reading its body', async () => {
    const redirect = jsonResponse(307, { ignored: true });
    const readBody = vi.spyOn(redirect, 'arrayBuffer');
    globalThis.fetch = vi.fn().mockResolvedValue(redirect) as never;

    await expect(requestWithRetry('https://example.com', {})).rejects.toBeInstanceOf(ApiError);
    expect(readBody).not.toHaveBeenCalled();
  });

  it('does not retry on 4xx (other than 408/429)', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(400, { error: 'bad' })));
    globalThis.fetch = fetchMock as never;

    const res = await requestWithRetry('https://example.com', { method: 'POST' }, { baseMs: 1 });
    expect(res.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries on 429', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(429, { error: 'slow down' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    globalThis.fetch = fetchMock as never;

    const res = await requestWithRetry('https://example.com', { method: 'POST' }, { baseMs: 1 });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('decodeJsonOrThrow', () => {
  it('returns the body on 2xx JSON', async () => {
    const body = await decodeJsonOrThrow(jsonResponse(200, { sessionId: 'SP_SESS_xyz' }));
    expect(body).toEqual({ sessionId: 'SP_SESS_xyz' });
  });

  it('throws AuthenticationError on 401', async () => {
    await expect(decodeJsonOrThrow(jsonResponse(401, { error: 'bad key' }))).rejects.toBeInstanceOf(
      AuthenticationError
    );
  });

  it('throws IdempotencyError on 409', async () => {
    await expect(
      decodeJsonOrThrow(jsonResponse(409, { error: 'key in flight' }))
    ).rejects.toBeInstanceOf(IdempotencyError);
  });

  it('throws ApiError on other 4xx', async () => {
    await expect(decodeJsonOrThrow(jsonResponse(422, { error: 'nope' }))).rejects.toBeInstanceOf(
      ApiError
    );
  });
});

describe('HTTP attempt limits', () => {
  const servers: Server[] = [];

  async function listen(handler: RequestListener): Promise<string> {
    const server = createServer(handler);
    servers.push(server);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    return `http://127.0.0.1:${address.port}`;
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    })));
  });

  it('does not follow a redirect or retry it, and keeps the key out of the error', async () => {
    const receivedAtTarget = vi.fn();
    const target = await listen((req, res) => {
      receivedAtTarget(req.headers['x-scanpay-key']);
      res.end('{}');
    });
    const receivedAtSource = vi.fn();
    const source = await listen((req, res) => {
      receivedAtSource(req.headers['x-scanpay-key']);
      res.writeHead(307, { location: `${target}/landed?key=fixture-key` }).end('fixture-key');
    });

    const error = await requestWithRetry(
      source,
      { headers: { 'X-Scanpay-Key': 'fixture-key' } },
      { retries: 2, baseMs: 1 },
    ).catch((err) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'The API address answered with a redirect. Check your API base URL.',
      statusCode: 307,
      responseBody: null,
    });
    expect(JSON.stringify(error)).not.toContain('fixture-key');
    expect(`${error.message}`).not.toContain(target);
    expect(receivedAtSource).toHaveBeenCalledTimes(1);
    expect(receivedAtSource).toHaveBeenCalledWith('fixture-key');
    expect(receivedAtTarget).not.toHaveBeenCalled();
  });

  it.each([false, true])('times out before and after headers (headers sent = %s)', async (sendHeaders) => {
    let attempts = 0;
    const source = await listen((_req, res) => {
      attempts++;
      if (sendHeaders) res.writeHead(200).flushHeaders();
    });
    const originalTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => originalTimeout(120));

    const error = await requestWithRetry(source, {}, { retries: 1, baseMs: 1 }).catch((err) => err);
    expect(error).toBeInstanceOf(NetworkError);
    expect(error.message).toBe('The API request timed out.');
    expect(error.cause).toBeUndefined();
    expect(timeout.mock.calls).toEqual([[30_000], [30_000]]);
    expect(attempts).toBe(2);
  });

  it('omits the query string from error messages', async () => {
    const sessionId = 'SP_SESS_querysecret';
    const source = await listen((_req, res) => {
      res.writeHead(502).end(JSON.stringify({ error: 'down' }));
    });
    const url = `${source}/getPaymentStatus?sessionId=${sessionId}`;

    const error = await requestWithRetry(url, { method: 'GET' }, { retries: 0 }).catch((err) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe(`HTTP 502 from ${source}/getPaymentStatus`);
    expect(error.message).not.toContain('?');
    expect(error.message).not.toContain(sessionId);
  });
});
