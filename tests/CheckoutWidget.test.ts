import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CheckoutWidget, LinkPass } from '../src/react';
import type { PaymentSession } from '../src/types';

const source = readFileSync(new URL('../src/react/CheckoutWidget.tsx', import.meta.url), 'utf8');
const sessionId = 'SP_SESS_abcdefghijklmnopqrstuvwxyz_';
const session: PaymentSession = {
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
  expiresAt: '2026-12-11T01:00:00Z',
};

function checkout(payment = session, showLinkPass?: boolean, theme?: 'light' | 'dark') {
  return renderToStaticMarkup(createElement(CheckoutWidget, {
    session: payment,
    pollUrl: '/payment-status',
    showLinkPass,
    theme,
  }));
}

function links(html: string) {
  return html.match(/<a [^>]*class="[^"]*\bscanpay-link-pass\b[^>]*"[^>]*>[^<]*<\/a>/g) ?? [];
}

describe('CheckoutWidget QR Pass', () => {
  it('limits the small code to the exact touch phone media query', () => {
    expect(checkout()).toContain('@media (hover: none) and (pointer: coarse) and (max-width: 599px), (hover: none) and (pointer: coarse) and (max-height: 599px)');
  });

  it.each([
    [299000, 'light', 'Waiting for payment · Expires in 4:59', 'font-weight:700;opacity:0.75'],
    [59000, 'light', 'Waiting for payment · Expires in 0:59', 'font-weight:700;opacity:1;color:#C62828'],
    [59000, 'dark', 'Waiting for payment · Expires in 0:59', 'font-weight:700;opacity:1;color:#ff4d4d'],
    [-1000, 'light', 'Waiting for payment...', 'font-weight:500'],
    [null, 'light', 'Waiting for payment...', 'font-weight:500'],
  ] as const)('renders the waiting row for offset %s in the %s theme', (offset, theme, label, style) => {
    const now = Date.parse('2026-12-16T00:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const expiresAt = offset === null ? '' : new Date(now + offset).toISOString();
      const row = checkout({ ...session, expiresAt }, undefined, theme).match(/<span role="timer"[^>]*>[^<]*<\/span>/)?.[0];
      expect(row).toContain(`>${label}</span>`);
      expect(row).toContain(style);
      expect(row).toContain('font-variant-numeric:tabular-nums');
      expect(row).not.toContain('aria-live');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not show a Pay to merchant line', () => {
    expect(source).not.toContain('Pay to');
  });

  it('does not tell shoppers to pay with a banking app', () => {
    expect(source).not.toMatch(/bank(ing)? app/i);
  });

  it('defaults the web QR to 234 px and keeps 176 px on a touch phone', () => {
    expect(source).toContain('var(--scanpay-qr-size, 234px)');
    expect(source).toContain('--scanpay-qr-size: 176px');
    expect(source).not.toContain('240px');
    expect(checkout()).toContain('234px');
  });

  it('describes scanning and confirming with a passkey', () => {
    expect(source).toContain('Scan → Passkey → Paid');
    expect(source).toContain('QR Pass — scan, then confirm with your passkey to pay with PayTo PayID');
  });

  it('shows the amount before the QR Pass and the caption after it', () => {
    const amountIndex = source.indexOf('Intl.NumberFormat');
    const qrIndex = source.indexOf('session.qrUrl');
    const captionIndex = source.indexOf('Scan → Passkey → Paid');

    expect(amountIndex).toBeGreaterThanOrEqual(0);
    expect(qrIndex).toBeGreaterThan(amountIndex);
    expect(captionIndex).toBeGreaterThan(qrIndex);
  });
});

describe('CheckoutWidget Link Pass', () => {
  it('renders exactly one link below the QR and immediately before the caption', () => {
    const html = checkout();
    const result = links(html);

    expect(result).toHaveLength(1);
    expect(result[0]).toContain(`href="${session.payUrl}"`);
    expect(result[0]).toContain('target="_blank"');
    expect(result[0]).toMatch(/rel="(?=[^"]*noopener)(?=[^"]*noreferrer)[^"]*"/);
    expect(result[0]).toContain('>Open in Scan &amp; Pay</a>');
    expect(html.indexOf(result[0])).toBeGreaterThan(html.indexOf('alt="QR Pass'));
    expect(html.indexOf(result[0])).toBeLessThan(html.indexOf('Scan → Passkey → Paid'));
  });

  it('keeps the QR and omits the link when disabled', () => {
    expect(links(checkout())).toHaveLength(1);
    const html = checkout(session, false);
    expect(html).toContain('alt="QR Pass');
    expect(links(html)).toHaveLength(0);
  });

  it.each([
    `http://pay.scanandpay.com.au/p/${sessionId}`,
    'javascript:void(0)',
    'data:text/html,checkout',
    `${session.payUrl}?q=1`,
    `${session.payUrl}#checkout`,
    `${session.payUrl}\n`,
    `https://a@b/p/${sessionId}`,
    `https://pay.example.test:8443/p/${sessionId}`,
    'https://pay.example.test/p/SP_SESS_abcdefghijklmnopqrstuvwxyz!',
    'https://pay.scanandpay.com.au/p/SP_SESS_short',
    '',
  ])('keeps the QR and omits the link for an invalid or missing URL (%j)', (payUrl) => {
    expect(links(checkout())).toHaveLength(1);
    const html = checkout({ ...session, payUrl });
    expect(html).toContain('alt="QR Pass');
    expect(links(html)).toHaveLength(0);
  });

  it('uses a different HTTPS host verbatim', () => {
    const payUrl = `https://pay.example.test/p/${sessionId}`;
    expect(links(checkout({ ...session, payUrl }))[0]).toContain(`href="${payUrl}"`);
  });

  it.each([
    ['PAID', 'light', 'font-weight:700', 'color:#1E8E5A', '✓</span> Payment Successful</span>', null],
    ['PAID', 'dark', 'font-weight:700', 'color:#2bc48a', '✓</span> Payment Successful</span>', null],
    ['EXPIRED', 'light', 'color:#C62828', '✕ Payment expired. Please try again.', null, 'EXPIRED'],
    ['EXPIRED', 'dark', 'color:#ff4d4d', '✕ Payment expired. Please try again.', null, 'EXPIRED'],
    ['FAILED', 'light', 'color:#C62828', '✕ Payment failed. Please try again.', null, 'FAILED'],
    ['FAILED', 'dark', 'color:#ff4d4d', '✕ Payment failed. Please try again.', null, 'FAILED'],
  ] as const)(
    'hides the QR, steps and link and shows the %s result in the %s theme',
    (status, theme, firstExpected, secondExpected, thirdExpected, forbidden) => {
      const html = checkout({ ...session, status }, true, theme);

      expect(html).toContain('$19.90');
      expect(html).toContain('AUD');
      expect(html).not.toContain('<img');
      expect(html).not.toContain('Scan → Passkey → Paid');
      expect(links(html)).toHaveLength(0);
      expect(html).toContain(firstExpected);
      expect(html).toContain(secondExpected);
      if (thirdExpected) expect(html).toContain(thirdExpected);
      if (forbidden) expect(html).not.toContain(forbidden);
    }
  );

  it.each([
    ['WAITING', { ...session, status: 'WAITING' }],
    ['lowercase waiting', { ...session, status: 'waiting' }],
    ['PROCESSING', { ...session, status: 'PROCESSING' }],
    ['empty status', { ...session, status: '' }],
    ['numeric status', { ...session, status: 123 as unknown as string }],
    ['missing status', (({ status: _status, ...rest }) => rest)(session) as PaymentSession],
  ] as const)('keeps waiting with QR, steps and link for %s', (_label, payment) => {
    const html = checkout(payment, true, 'light');

    expect(html).toContain('class="scanpay-qr-image"');
    expect(html).toContain('Scan → Passkey → Paid');
    expect(html).toContain('role="timer"');
    expect(html).not.toContain('Payment failed');
    expect(links(html)).toHaveLength(1);
  });

  it('keeps the base class and drops the default inline styling for a custom class', () => {
    const html = renderToStaticMarkup(createElement(LinkPass, {
      session, className: 'merchant-link', label: 'Open payment',
    }));
    const result = links(html);

    expect(result).toHaveLength(1);
    expect(result[0]).toContain('merchant-link');
    expect(result[0]).toContain('>Open payment</a>');
    expect(result[0]).not.toContain(' style=');
  });

  it('treats an empty class as default and merges the custom style', () => {
    const html = renderToStaticMarkup(createElement(LinkPass, {
      session, className: '', style: { fontSize: '18px' },
    }));
    const [link] = links(html);

    expect(link).toContain('class="scanpay-link-pass"');
    expect(link).toContain('data-scanpay-link-pass-default');
    expect(link).toContain('min-height:var(--scanpay-link-height, 44px)');
    expect(link).toContain('font-size:18px');
    expect(link).not.toContain('font-size:var(');
  });

  it('applies explicit styles without the default look when a custom class is set', () => {
    const html = renderToStaticMarkup(createElement(LinkPass, {
      session, className: 'merchant-link', style: { fontSize: '18px' },
    }));
    const [link] = links(html);

    expect(link).toContain('class="scanpay-link-pass merchant-link"');
    expect(link).toContain('style="font-size:18px"');
    expect(link).not.toContain('data-scanpay-link-pass-default');
  });
});
