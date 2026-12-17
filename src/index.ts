import { isIPv4 } from 'node:net';
import { ValidationError } from './errors';
import { RefundResource } from './resources/RefundResource';
import { SessionResource } from './resources/SessionResource';
import { requestWithRetry, RetryOptions } from './transport';
import { CreateRefundRequest, CreateSessionRequest, PaymentSession, Refund } from './types';
import { WebhookVerifier } from './webhook';

export interface ScanAndPayOptions {
  baseUrl?: string;
  retry?: RetryOptions;
}

export interface ScanAndPayCredentials extends ScanAndPayOptions {
  merchantId: string;
  apiBaseUrl?: string;
  apiSecret: string;
  webhookSecret?: string | null;
}

const VISIBLE_ASCII = /^[\x21-\x7E]+$/;
const BASE_URL_ERROR = 'baseUrl must be a full address, for example https://api.scanandpay.com.au';
const LOCAL_HTTP_HOSTS = new Set(['localhost', '[::1]']);

function parseApiSecret(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError('apiSecret is required');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError('apiSecret is required');
  }
  if (!VISIBLE_ASCII.test(trimmed)) {
    throw new ValidationError('apiSecret must not contain spaces or line breaks');
  }
  return trimmed;
}

function parseBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new ValidationError(BASE_URL_ERROR);
  }
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ValidationError(BASE_URL_ERROR);
  }
  const loopbackV4 = parsed.hostname.startsWith('127.') && isIPv4(parsed.hostname);
  const localHttp = parsed.protocol === 'http:' && (LOCAL_HTTP_HOSTS.has(parsed.hostname) || loopbackV4);
  if (parsed.username || parsed.password || (parsed.protocol !== 'https:' && !localHttp)) {
    throw new ValidationError(BASE_URL_ERROR);
  }
  return trimmed;
}

export class ScanAndPay {
  public static readonly DEFAULT_BASE_URL = 'https://api.scanandpay.com.au';
  public readonly sessions: SessionResource;
  public readonly refunds: RefundResource;
  private _webhooks?: WebhookVerifier;
  private readonly merchantId: string;
  private readonly apiSecret: string;
  private readonly webhookSecret?: string;
  private readonly baseUrl: string;

  constructor(credentials: ScanAndPayCredentials);
  constructor(merchantId: string, apiSecret: string, webhookSecret?: string | null, options?: ScanAndPayOptions);
  constructor(
    merchantIdOrCredentials: string | ScanAndPayCredentials,
    apiSecretArg?: string,
    webhookSecretArg?: string | null,
    optionsArg: ScanAndPayOptions = {}
  ) {
    const isCredentialsObject =
      typeof merchantIdOrCredentials === 'object' && merchantIdOrCredentials !== null;
    const rawWebhookSecret: unknown = isCredentialsObject
      ? merchantIdOrCredentials.webhookSecret
      : webhookSecretArg;
    if (
      rawWebhookSecret !== undefined &&
      rawWebhookSecret !== null &&
      typeof rawWebhookSecret !== 'string'
    ) {
      throw new ValidationError(
        'webhookSecret must be text. Pass options as the fourth argument, or pass one credentials object.'
      );
    }

    const credentials: Partial<ScanAndPayCredentials> = isCredentialsObject
      ? merchantIdOrCredentials
      : {
          merchantId: merchantIdOrCredentials,
          apiSecret: apiSecretArg,
          webhookSecret: typeof rawWebhookSecret === 'string' ? rawWebhookSecret : undefined,
          ...optionsArg,
        };

    const merchantId = credentials.merchantId;
    if (!merchantId) throw new ValidationError('merchantId is required');
    const apiSecret = parseApiSecret(credentials.apiSecret);
    const webhookSecret = typeof rawWebhookSecret === 'string' ? rawWebhookSecret : undefined;
    const rawBaseUrl = (credentials.baseUrl ?? credentials.apiBaseUrl) ?? ScanAndPay.DEFAULT_BASE_URL;
    const baseUrl = parseBaseUrl(rawBaseUrl);

    this.merchantId = merchantId;
    this.apiSecret = apiSecret;
    this.webhookSecret = webhookSecret;
    this.baseUrl = baseUrl;
    this.sessions = new SessionResource(this.merchantId, this.baseUrl, this.apiSecret, credentials.retry);
    this.refunds = new RefundResource(this.merchantId, this.baseUrl, this.apiSecret, credentials.retry);
  }

  get webhooks(): WebhookVerifier {
    if (!this.webhookSecret) {
      throw new ValidationError('webhookSecret is required to use the webhooks resource');
    }
    if (!this._webhooks) {
      this._webhooks = new WebhookVerifier(this.webhookSecret);
    }
    return this._webhooks;
  }

  async createSession(params: CreateSessionRequest): Promise<PaymentSession> {
    return this.sessions.create(params);
  }

  async getStatus(sessionId: string): Promise<PaymentSession> {
    return this.sessions.retrieve(sessionId);
  }

  async createRefund(params: CreateRefundRequest): Promise<Refund> {
    return this.refunds.create(params);
  }

  async ping(): Promise<boolean> {
    try {
      const response = await requestWithRetry(`${this.baseUrl}/ping`, { method: 'GET' }, { retries: 0 });
      const data = (await response.json()) as { success: boolean };
      return data.success === true;
    } catch {
      return false;
    }
  }
}

export * from './errors';
export * from './idempotency';
export * from './types';
export { API_VERSION, LINK_PASS_LABEL, SDK_VERSION, SDK_USER_AGENT } from './constants';
export { WebhookVerifier } from './webhook';
export type { RetryOptions } from './transport';
