import { describe, expect, it } from 'vitest';
import {
  formatTimeLeft,
  shouldCheckOnPageShow,
  shouldCheckOnVisible,
  shouldShowLinkPass,
  statusUrl,
} from '../src/react/checkout-status';

describe('formatTimeLeft', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');

  it.each([
    [0, null],
    [59400, '1:00'],
    [60000, '1:00'],
    [300000, '5:00'],
    [1, '0:01'],
  ] as const)('formats an expiry %i ms away as %s', (offset, expected) => {
    expect(formatTimeLeft(new Date(now + offset).toISOString(), now)).toBe(expected);
  });

  it('omits unreadable expiries', () => {
    expect(formatTimeLeft('junk', now)).toBeNull();
  });
});

describe('checkout status decisions', () => {
  it.each([
    ['WAITING', true],
    ['PAID', false],
    ['FAILED', false],
    ['EXPIRED', false],
    ['waiting', true],
    ['PROCESSING', true],
    ['', true],
    [123 as unknown as string, true],
    [undefined, true],
    [null, true],
  ] as const)('decides whether to show Link Pass for %s', (status, expected) => {
    expect(shouldShowLinkPass(status)).toBe(expected);
  });

  it.each([
    { persisted: true, terminal: false, expected: true },
    { persisted: false, terminal: false, expected: false },
    { persisted: true, terminal: true, expected: false },
  ])('checks on page show with persisted=$persisted and terminal=$terminal', ({ expected, ...page }) => {
    expect(shouldCheckOnPageShow(page)).toBe(expected);
  });

  it.each([
    { visible: true, terminal: false, expected: true },
    { visible: false, terminal: false, expected: false },
    { visible: true, terminal: true, expected: false },
  ])('checks on visibility change with visible=$visible and terminal=$terminal', ({ expected, ...page }) => {
    expect(shouldCheckOnVisible(page)).toBe(expected);
  });
});

describe('statusUrl', () => {
  const baseUrl = 'https://shop.example.com/checkout/';

  it('appends sessionId with ? when pollUrl has no query', () => {
    expect(statusUrl('/api/scanandpay/status', 'SP_SESS_abc', baseUrl))
      .toBe('https://shop.example.com/api/scanandpay/status?sessionId=SP_SESS_abc');
  });

  it('appends sessionId with & when pollUrl already has a query', () => {
    expect(statusUrl('/index.php?route=status', 'SP_SESS_abc', baseUrl))
      .toBe('https://shop.example.com/index.php?route=status&sessionId=SP_SESS_abc');
  });

  it('encodes sessionId characters that need URI encoding', () => {
    expect(statusUrl('/api/status', 'SP_SESS_a&b=1#c', baseUrl))
      .toBe('https://shop.example.com/api/status?sessionId=SP_SESS_a%26b%3D1%23c');
    expect(statusUrl('/index.php?route=status', 'SP_SESS_a b/c', baseUrl))
      .toBe('https://shop.example.com/index.php?route=status&sessionId=SP_SESS_a+b%2Fc');
  });

  it.each([
    ['/status#result', 'https://shop.example.com/status?sessionId=SP_SESS_abc#result'],
    ['/status?sessionId=old&route=status&sessionId=older#result', 'https://shop.example.com/status?sessionId=SP_SESS_abc&route=status#result'],
    ['/status?sig=a%20b~%2f&&%73essionId=old&flag&sig=c+d#result', 'https://shop.example.com/status?sig=a%20b~%2f&&%73essionId=SP_SESS_abc&flag&sig=c+d#result'],
    ["/status?sig='raw'&sessionId#result", "https://shop.example.com/status?sig='raw'&sessionId=SP_SESS_abc#result"],
    ['https://example.com/status#result', 'https://example.com/status?sessionId=SP_SESS_abc#result'],
    ['status#result', 'https://shop.example.com/checkout/status?sessionId=SP_SESS_abc#result'],
  ])('updates the query before the fragment in %s', (url, expected) => {
    expect(statusUrl(url, 'SP_SESS_abc', baseUrl)).toBe(expected);
  });

  it('preserves the bytes of an already-correct signed URL', () => {
    const signed = 'https://SHOP.example.com:443/status?%73essionId=SP_SESS_%61bc&sig=a%20b~%2f&&flag#result';
    expect(statusUrl(signed, 'SP_SESS_abc', baseUrl)).toBe(signed);
    expect(statusUrl(signed.replace('&sig=', '&sessionId=older&sig='), 'SP_SESS_abc', baseUrl)).toBe(signed);
    const relative = '/status?sessionId=SP_SESS_abc&sig=a%20b~%2f#result';
    expect(statusUrl(relative, 'SP_SESS_abc', baseUrl)).toBe(relative);
  });
});
