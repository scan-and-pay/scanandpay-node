import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaymentSession } from '../src/types';

interface EffectRecord {
  deps?: readonly unknown[];
  cleanup?: void | (() => void);
}

class HookHarness {
  private states: unknown[] = [];
  private effects: EffectRecord[] = [];
  private pendingEffects: Array<{ index: number; effect: () => void | (() => void) }> = [];
  private stateCursor = 0;
  private effectCursor = 0;

  useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
    const index = this.stateCursor++;
    if (!(index in this.states)) {
      this.states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      const prev = this.states[index] as T;
      this.states[index] = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
    };
    return [this.states[index] as T, setState];
  }

  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void {
    const index = this.effectCursor++;
    const prev = this.effects[index];
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((d, i) => !Object.is(d, prev.deps![i]));
    if (changed) {
      this.effects[index] = { deps, cleanup: prev?.cleanup };
      this.pendingEffects.push({ index, effect });
    }
  }

  render(fn: () => ReturnType<typeof import('../src/react/CheckoutWidget').CheckoutWidget>): string {
    this.stateCursor = 0;
    this.effectCursor = 0;
    activeHarness = this;
    let tree: ReturnType<typeof fn>;
    try {
      tree = fn();
    } finally {
      activeHarness = null;
    }
    const html = renderToStaticMarkup(tree);
    this.flushEffects();
    return html;
  }

  private flushEffects(): void {
    const queue = this.pendingEffects.splice(0);
    for (const { index, effect } of queue) {
      const prev = this.effects[index];
      if (typeof prev?.cleanup === 'function') prev.cleanup();
      const cleanup = effect();
      this.effects[index] = { ...prev, cleanup };
    }
  }

  unmount(): void {
    for (const record of this.effects) {
      if (typeof record?.cleanup === 'function') record.cleanup();
    }
    this.effects = [];
  }
}

let activeHarness: HookHarness | null = null;

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (initial: unknown) =>
      activeHarness ? activeHarness.useState(initial) : actual.useState(initial),
    useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) =>
      activeHarness ? activeHarness.useEffect(effect, deps) : actual.useEffect(effect, deps),
  };
});

import { CheckoutWidget } from '../src/react/CheckoutWidget';

const sessionId = 'SP_SESS_abcdefghijklmnopqrstuvwxyz_';
const waitingSession: PaymentSession = {
  success: true,
  sessionId,
  payUrl: `https://pay.scanandpay.com.au/p/${sessionId}`,
  qrUrl: 'data:image/png;base64,AA==',
  payId: null,
  amountCents: 1990,
  amount: 19.90,
  currency: 'AUD',
  reference: 'ORDER-1001',
  status: 'WAITING',
  ui_state: 'AMBER',
  expiresAt: '2026-12-16T01:00:00Z',
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function stubBrowser(fetchMock: ReturnType<typeof vi.fn>) {
  vi.useFakeTimers();
  vi.stubGlobal('document', {
    baseURI: 'https://example.com/checkout/',
    visibilityState: 'visible',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  });
  vi.stubGlobal('fetch', fetchMock);
}

describe('CheckoutWidget polling end states', () => {
  it.each([
    ['PAID', 'light', 'font-weight:700', 'color:#1E8E5A', '✓</span> Payment Successful</span>', null],
    ['PAID', 'dark', 'font-weight:700', 'color:#2bc48a', '✓</span> Payment Successful</span>', null],
    ['EXPIRED', 'light', 'color:#C62828', '✕ Payment expired. Please try again.', null, 'EXPIRED'],
    ['EXPIRED', 'dark', 'color:#ff4d4d', '✕ Payment expired. Please try again.', null, 'EXPIRED'],
    ['FAILED', 'light', 'color:#C62828', '✕ Payment failed. Please try again.', null, 'FAILED'],
    ['FAILED', 'dark', 'color:#ff4d4d', '✕ Payment failed. Please try again.', null, 'FAILED'],
  ] as const)(
    'removes the QR, steps and link when polling reaches %s in the %s theme',
    async (endStatus, theme, firstExpected, secondExpected, thirdExpected, forbidden) => {
      const fetchMock = vi.fn().mockResolvedValue({
        json: async () => ({ status: endStatus }),
      });
      stubBrowser(fetchMock);

      const harness = new HookHarness();
      const render = () => harness.render(() => CheckoutWidget({
        session: waitingSession,
        pollUrl: '/payment-status',
        theme,
      }));

      try {
        const initialHtml = render();
        expect(initialHtml).toContain('class="scanpay-qr-image"');
        expect(initialHtml).toContain('Scan → Passkey → Paid');
        expect(initialHtml).toContain('Open in Scan &amp; Pay');

        await vi.advanceTimersByTimeAsync(3000);
        const endedHtml = render();

        expect(endedHtml).toContain('$19.90');
        expect(endedHtml).toContain('AUD');
        expect(endedHtml).not.toContain('<img');
        expect(endedHtml).not.toContain('Scan → Passkey → Paid');
        expect(endedHtml).not.toContain('scanpay-link-pass');
        expect(endedHtml).toContain(firstExpected);
        expect(endedHtml).toContain(secondExpected);
        if (thirdExpected) expect(endedHtml).toContain(thirdExpected);
        if (forbidden) expect(endedHtml).not.toContain(forbidden);

        await vi.advanceTimersByTimeAsync(6000);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      } finally {
        harness.unmount();
      }
    }
  );

  it('calls onSuccess on mount when already PAID without polling', async () => {
    const fetchMock = vi.fn();
    stubBrowser(fetchMock);
    const onSuccess = vi.fn();
    const onExpired = vi.fn();
    const harness = new HookHarness();

    try {
      const html = harness.render(() => CheckoutWidget({
        session: { ...waitingSession, status: 'PAID' },
        pollUrl: '/payment-status',
        onSuccess,
        onExpired,
      }));

      expect(html).toContain('Payment Successful');
      expect(html).not.toContain('<img');
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess).toHaveBeenCalledWith(sessionId);
      expect(onExpired).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(6000);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it.each([
    ['lowercase waiting', { status: 'waiting' }],
    ['PROCESSING', { status: 'PROCESSING' }],
    ['empty status', { status: '' }],
    ['numeric status', { status: 123 }],
    ['missing status property', { status: undefined }],
    ['answer without status', { error: 'temporary' }],
  ] as const)(
    'keeps waiting, keeps the QR Pass and keeps polling on %s',
    async (_label, payload) => {
      const fetchMock = vi.fn().mockResolvedValue({
        json: async () => payload,
      });
      stubBrowser(fetchMock);
      const onSuccess = vi.fn();
      const onExpired = vi.fn();
      const harness = new HookHarness();
      const render = () => harness.render(() => CheckoutWidget({
        session: waitingSession,
        pollUrl: '/payment-status',
        onSuccess,
        onExpired,
      }));

      try {
        render();

        await vi.advanceTimersByTimeAsync(3000);
        const afterFirstPoll = render();

        expect(afterFirstPoll).toContain('class="scanpay-qr-image"');
        expect(afterFirstPoll).toContain('Scan → Passkey → Paid');
        expect(afterFirstPoll).toContain('Open in Scan &amp; Pay');
        expect(afterFirstPoll).toContain('role="timer"');
        expect(afterFirstPoll).not.toContain('Payment failed');
        expect(onSuccess).not.toHaveBeenCalled();
        expect(onExpired).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(3000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        harness.unmount();
      }
    }
  );

  it.each([
    ['lowercase waiting', { ...waitingSession, status: 'waiting' }],
    ['PROCESSING', { ...waitingSession, status: 'PROCESSING' }],
    ['empty status', { ...waitingSession, status: '' }],
    ['numeric status', { ...waitingSession, status: 123 as unknown as string }],
    ['missing status', (({ status: _status, ...rest }) => rest)(waitingSession) as PaymentSession],
  ] as const)(
    'mounts as waiting and keeps polling when initial session has %s',
    async (_label, initialSession) => {
      const fetchMock = vi.fn().mockResolvedValue({
        json: async () => ({ status: 'WAITING' }),
      });
      stubBrowser(fetchMock);
      const onSuccess = vi.fn();
      const onExpired = vi.fn();
      const harness = new HookHarness();

      try {
        const html = harness.render(() => CheckoutWidget({
          session: initialSession,
          pollUrl: '/payment-status',
          onSuccess,
          onExpired,
        }));

        expect(html).toContain('class="scanpay-qr-image"');
        expect(html).toContain('Scan → Passkey → Paid');
        expect(html).toContain('Open in Scan &amp; Pay');
        expect(html).toContain('role="timer"');
        expect(html).not.toContain('Payment failed');
        expect(onSuccess).not.toHaveBeenCalled();
        expect(onExpired).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(3000);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(3000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        harness.unmount();
      }
    }
  );
});
