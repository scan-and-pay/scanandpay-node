import { describe, expect, it } from 'vitest';
import {
  shouldCheckOnPageShow,
  shouldCheckOnVisible,
  shouldShowLinkPass,
} from '../src/react/checkout-status';

describe('checkout status decisions', () => {
  it.each([
    ['WAITING', true],
    ['PAID', false],
    ['FAILED', false],
    ['EXPIRED', false],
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
