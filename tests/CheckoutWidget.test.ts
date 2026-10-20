import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../src/react/CheckoutWidget.tsx', import.meta.url), 'utf8');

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
