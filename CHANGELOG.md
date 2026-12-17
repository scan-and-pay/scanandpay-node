# Changelog

## [Unreleased]

## [1.2026.3] - 2026-12-18

### Added

- `createSession()`, `getStatus()` and verified webhook notices carry the payment reference the customer sees (`createSession()` and `getStatus()` return an empty string when a payment has none).
- The QR Pass shows the time left while a payment is waiting.

### Changed

- Only touch phones use the smaller QR code.
- The end of a payment reads "Payment expired. Please try again." or "Payment failed. Please try again.", in colours that are easier to read.
- When a payment has ended, the QR Pass is no longer shown, only the amount and the result.
- The README says where refunds are made: in the Business Portal, under Payments.

### Fixed

- The status address may already contain a query string.
- SDK errors keep their names in the published package.

### Security

- Redirects are refused.
- Errors never contain a secret or a payment session number.
- Each attempt ends after 30 seconds.
- A signed notice without a whole-number time or without a nonce is refused.
- An API secret with a space or line break inside is refused.
- `baseUrl` must be an https address (http only for localhost).
- Options passed in place of the webhook secret are refused.

## [1.2026.2] - 2026-12-11

### Added

- Link Pass: `CheckoutWidget` shows an "Open in Scan & Pay" link under the QR code, so a shopper on a phone can pay in the app with one tap. Turn it off with `showLinkPass={false}`, or place the new `LinkPass` component anywhere; `LINK_PASS_LABEL` is exported.

### Changed

- The widget checks the payment status as soon as the shopper returns to the page, and does not poll a session that has already ended.

## [1.2026.1] - 2026-11-17

### Changed

- Version scheme: one `1.<year>.<build>` per package on every registry (no API change).

## [0.4.4] - 2026-10-28

### Changed

- The currency line under the amount ("AUD") is drawn at 75% opacity instead of 50%, so it meets the WCAG 2.1 AA contrast minimum, matching the Scan & Pay till.

## [0.4.3] - 2026-10-20

### Changed

- The checkout widget shows the amount above the QR Pass and "Scan → Passkey → Paid" below it, matching the Scan & Pay till.
- The "Pay to" merchant line is gone.
- The QR alt text no longer tells the customer to use a banking app.

## [0.4.2] - 2026-10-17

### Changed

- `payId` is deprecated on `createSession` and is no longer sent to the API.
- `PaymentSession.payId` is now `string | null`.
- Dropped `payId` from README examples.
- Widget copy reads PayTo PayID.

### Fixed

- README samples all used the removed `amount` (float dollars) field —
  every `createSession`/`createRefund` example now uses `amountCents`
  (integer cents), matching the SDK's actual, tested request shape.
- `SDK_VERSION` now matches `package.json` (`0.4.1`) instead of the
  stale `0.4.0` baked into every `X-Scanpay-Sdk` header.
- `payId` and `merchantName` are now optional on `createSession()` and
  are only sent to the API when supplied — the server already resolves
  both from your Business Portal profile.
- `CheckoutWidget` now displays `amountCents / 100` instead of the
  deprecated `amount` field.

### Added

- README: new **Refunds** section with a `createRefund` example.

### Documentation

- README: the `IdempotencyError` row in the Errors table now says this
  is reserved — the API does not return HTTP 409 today.

## [0.4.1] - 2026-05-13

### Added

- `ScanAndPay` now accepts the Business app credential object shape:
  `{ merchantId, apiBaseUrl, apiSecret, webhookSecret }`.

### Documentation

- README quickstart now lists the exact Integration credentials:
  Merchant ID, API Base URL, API Secret, Webhook Secret.

All notable changes to `@scanandpay/node` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this package adheres to [SemVer](https://semver.org/spec/v2.0.0.html)
once it reaches `1.0.0`. Pre-1.0 minor versions may include breaking changes.

## [0.3.0] — 2026-05-07

### Added

- **`metadata` field on `createSession`.** Free-form key/value bag (max
  50 keys, 500 chars each) echoed back unchanged in the webhook event
  payload + `getStatus` response. Use for correlation IDs, customer
  references, A/B-test buckets, etc.
- **API versioning header (`Scanpay-Version: 2026-05-07`).** Outbound
  on every request — pins the SDK to a date-stamped API contract so
  future wire-format changes don't break already-installed SDKs.
- **SDK identification header (`X-Scanpay-Sdk: scanandpay-node/0.3.0`).**
  Sent on every request for support correlation.
- New exports: `API_VERSION`, `SDK_VERSION`, `SDK_USER_AGENT`,
  `Metadata` type.
- `WebhookEvent` + `PaymentSession` types now include optional
  `metadata` field.

### Documentation

- README: new **Metadata** + **API versioning** sections.

## [0.2.3] — 2026-05-06

### Documentation

- README: new **Integration pitfalls** section covering common mistakes
  third-party integrators hit (amount type, idempotency, webhook
  verification timing, terminal-state handling).

## [0.2.2] — 2026-05-05

### Fixed

- **`CheckoutWidget` is now the canonical export name** from `@scanandpay/node/react`.
  Previously exported as `ScanAndPayCheckout` (mismatched the file name and the README).
  `import { CheckoutWidget } from '@scanandpay/node/react'` now works correctly.
  `CheckoutWidgetProps` replaces `ScanAndPayCheckoutProps`.

## [0.2.1] — 2026-05-05

### Fixed

- **`amount` is now float dollars, not integer cents.** The v0.2.0 assumption
  that the API uses cents was wrong — the Scan & Pay API accepts and returns
  `amount` as a float dollar value (e.g. `19.90` for $19.90). The `assertCents`
  validator and the `Cents` / `cents()` helpers have been removed. Pass the
  dollar amount directly: `amount: 19.90`.
- `PaymentSession.amount` and `WebhookEvent.amount` are now documented as
  float dollars.
- Per-session ceiling corrected from 100,000,000 cents to $1,000,000.

### Migration from v0.2.0

```diff
- await client.createSession({ amount: 1990, ... })
+ await client.createSession({ amount: 19.90, ... })

- import { cents } from '@scanandpay/node';
- amount: cents(1990)
+ amount: 19.90
```

If you were using `$session->amount / 100` for display, remove the division —
the value is already in dollars.

## [0.2.0] — 2026-05-04

### Breaking

- **`amount` is now strictly integer cents.** Float values (e.g. `19.90`)
  are rejected with `ValidationError` *before* any network call. Migrate
  by multiplying by 100 and rounding: `Math.round(19.90 * 100) === 1990`.
- **All thrown errors now extend `ScanAndPayError`** instead of bare
  `Error`. Callers branching on `instanceof Error` keep working; callers
  parsing `.message` strings should switch to `instanceof ValidationError`,
  `instanceof AuthenticationError`, etc.
- **`ScanAndPay` constructor signature** — the optional `baseUrl` positional
  argument moved into an options object: `new ScanAndPay(id, secret, whSecret, { baseUrl })`.
  The webhookSecret position is unchanged.

### Added

- `cents()` helper + `Cents` branded type for opt-in compile-time money safety.
- `Idempotency-Key` header sent on every `createSession` call. UUIDv7 by
  default; pass `idempotencyKey` to override.
- Automatic transport retry on transient failures (5xx, 408, 429, network)
  with exponential backoff: 250ms / 500ms / 1000ms over 3 retries by default.
  Override per call via `retry: { retries, baseMs }`.
- Custom error classes: `ScanAndPayError` (base), `ValidationError`,
  `AuthenticationError`, `ApiError` (with `statusCode` + `responseBody`),
  `NetworkError`, `IdempotencyError`, `WebhookSignatureError`.
- `source: 'shop-app'` accepted as a first-party platform identifier.
- `LICENSE` (Apache-2.0) at the package root.
- 22 → 60 tests covering cents, idempotency, retry, errors.

### Changed

- `WebhookVerifier` now throws typed `WebhookSignatureError` instead of
  generic `Error`.
- Every API response is decoded through a single helper that maps HTTP
  status codes to typed errors (401 → `AuthenticationError`, 409 →
  `IdempotencyError`, other non-2xx → `ApiError`).

### Migration notes

```diff
- await client.createSession({ amount: 19.90, ... })
+ await client.createSession({ amount: 1990, ... })

- new ScanAndPay(id, secret, wh, 'https://api.example.dev')
+ new ScanAndPay(id, secret, wh, { baseUrl: 'https://api.example.dev' })

- } catch (err) { if (err.message === 'Invalid signature') { ... } }
+ } catch (err) { if (err instanceof WebhookSignatureError) { ... } }
```

## [0.1.0] — 2026-05-04

Initial release. Client init, `sessions.create`, `sessions.retrieve`,
`webhooks.verify`, React `<CheckoutWidget>` and `usePaymentStatus`.
