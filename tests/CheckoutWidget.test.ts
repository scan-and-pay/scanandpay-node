import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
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

function checkout(payment = session, showLinkPass?: boolean) {
  return renderToStaticMarkup(createElement(CheckoutWidget, {
    session: payment,
    pollUrl: '/payment-status',
    showLinkPass,
  }));
}

function links(html: string) {
  return html.match(/<a [^>]*class="[^"]*\bscanpay-link-pass\b[^>]*"[^>]*>[^<]*<\/a>/g) ?? [];
}

describe('CheckoutWidget QR Pass', () => {
  it('does not show a Pay to merchant line', () => {
    expect(source).not.toContain('Pay to');
  });

  it('does not tell shoppers to pay with a banking app', () => {
    expect(source).not.toMatch(/bank(ing)? app/i);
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

  it.each(['PAID', 'FAILED', 'EXPIRED'])('omits the link when the given session is %s', (status) => {
    const html = checkout({ ...session, status });

    expect(links(html)).toHaveLength(0);
    expect(html).toContain('alt="QR Pass');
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
