# @scanandpay/node

**Buy now with PayTo PayID.** QR Pass, NFC Pass and Link Pass instant PayTo PayID verification at checkout.

Official Node.js SDK for [Scan & Pay](https://docs.scanandpay.com.au) —
generate PayTo PayID QR codes and payment links from any Node.js backend
(Express, NestJS, Next.js, etc.), then react to our signed webhook when a
payment is confirmed. Includes React components for the frontend.

Your backend mints a session, we run the payment surface, our webhook
confirms back to you.

## How the pieces fit

```
Your backend     ──  createSession()   ─▶  Scan & Pay API     (mint QR + pay URL)
Customer phone   ──  scans QR          ─▶  pay.scanandpay.com.au   (we collect payment)
Scan & Pay       ──  signed webhook    ─▶  Your backend       (payment confirmation)
```

You never handle funds, banking credentials, or PayID resolution — the SDK
generates the link, the customer pays on our hosted surface, and you receive
a verified webhook telling you the order is paid.

## Install

```bash
npm install @scanandpay/node
# or
yarn add @scanandpay/node
```

## Quickstart (Node.js)

```typescript
import { ScanAndPay } from '@scanandpay/node';

const client = new ScanAndPay({
  merchantId: process.env.SCANANDPAY_MERCHANT_ID!,
  apiBaseUrl: process.env.SCANANDPAY_API_BASE_URL!,
  apiSecret: process.env.SCANANDPAY_API_SECRET!,
  webhookSecret: process.env.SCANANDPAY_WEBHOOK_SECRET, // optional
});

// 1. Create a session at checkout. amountCents is an integer number of
//    cents. Payments go to your business profile configured in the
//    Business Portal.
const session = await client.createSession({
  amountCents: 1990,                         // $19.90
  platformOrderId: 'order_456',
});

// 2. Set your webhook address in the Business Portal (Settings → Integrations → Webhook address)
//    and verify incoming webhooks with the SDK helper.
import { WebhookSignatureError } from '@scanandpay/node';

app.post('/webhooks/scanandpay', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const signature = (req.headers['x-scanpay-signature'] as string) ?? '';
    const event = client.webhooks.verify(signature, req.body.toString('utf8'));

    if (event.status === 'confirmed') {
      // Fulfil the order only if event.amount equals the order amount in dollars.
      const reference = event.reference;
      // Store and display reference on the order identified by event.order_id.
    }

    res.json({ received: true });
  } catch (err) {
    if (err instanceof WebhookSignatureError) {
      return res.status(401).send('Webhook verification failed');
    }
    throw err;
  }
});
```

## Amount format

`amountCents` is always **a positive integer number of cents** (e.g. `1990`
for $19.90). This matches the Scan & Pay API directly — no float rounding
to worry about.

```ts
amountCents: 1990     // ✓ $19.90
amountCents: 50       // ✓ $0.50
amountCents: 100000   // ✓ $1,000.00
amountCents: -1       // ✗ ValidationError — must be greater than 0
amountCents: 0        // ✗ ValidationError — must be greater than 0
```

The SDK validates that `amountCents` is a positive integer not exceeding
100,000,000 (=$1,000,000) and throws `ValidationError` before any network
call.

## Metadata

Attach a free-form key/value bag to any session. We echo it back unchanged
in the webhook payload + `getStatus` response, so you can correlate the
payment with your own order/customer/cart records.

```ts
await client.createSession({
  amountCents: 1990,
  platformOrderId: 'order_456',
  metadata: {
    customer_id: 'cus_42',
    cart_id: 'cart_99',
  },
});
```

Limits: max **50 keys**, max **500 chars** per key + value (validated
client-side before any network call). Don't put secrets here — metadata
isn't encrypted at rest in any special way.

## Refunds

Refunds are made in the Business Portal, under Payments. The money goes back
to the customer's bank account.

## API versioning

The SDK pins itself to a date-stamped API contract via the `Scanpay-Version`
header (e.g. `2026-05-11`). When we evolve the wire format, your
already-installed SDK keeps running against the contract it was built for.
Upgrade at your own pace.

```ts
import { API_VERSION, SDK_VERSION } from '@scanandpay/node';

console.log(API_VERSION); // 2026-05-11
console.log(SDK_VERSION); // 1.2026.3
```

## Idempotency

Each `platformOrderId` gets one payment. The same ID always returns that
payment, also after it was paid, failed or expired. For a new try, send a
new ID, for example `order_456-2`.

```ts
await client.createSession({
  amountCents: 1990,
  platformOrderId: 'order_456',
});
```

## Retries

Transient failures (5xx, 408, 429, network errors) are retried 3× with
exponential backoff (250ms / 500ms / 1000ms). Each attempt has a 30-second
timeout. Requests refuse redirects. Tune retries per request:

```ts
await client.createSession({
  amountCents: 1990,
  platformOrderId: 'order_456',
  retry: { retries: 5, baseMs: 100 },
});
```

## Quickstart (React)

```tsx
import { CheckoutWidget } from '@scanandpay/node/react';

function CheckoutPage({ session }) {
  return (
    <CheckoutWidget
      session={session}
      pollUrl="/api/scanandpay/status"
      onSuccess={(sessionId) => { window.location.href = '/thank-you'; }}
      theme="light"
    />
  );
}
```

### Link Pass

`CheckoutWidget` shows **Open in Scan & Pay** under the QR card. Shoppers tap
it to open their order in Scan & Pay. Pass the session you created. A
retrieved session has no link.

Set `showLinkPass={false}` to hide the link. To place it elsewhere, import
`LinkPass` from `@scanandpay/node/react` and render
`<LinkPass session={session} />`. For fully custom markup, use the created
session's `payUrl` as the destination.

A non-empty `className` replaces the default look and keeps `scanpay-link-pass`, while `style` overrides individual default styles when the default look is active. With a custom class, `style` is applied as given.

Set `--scanpay-qr-size` on the page around `CheckoutWidget` to change the 234 px default.
Use 234, 273 or 312 px for even QR squares. Touch phones use 176 px.

## Errors

All thrown errors extend `ScanAndPayError`:

| Class | When |
|---|---|
| `ValidationError` | Bad input rejected before any HTTP call |
| `AuthenticationError` | API rejected `X-Scanpay-Key` (rotate the secret) |
| `ApiError` | Non-2xx response — has `statusCode` + `responseBody` |
| `NetworkError` | Transport failure after exhausting retries |
| `IdempotencyError` | Same idempotency key already used for a different refund. |
| `WebhookSignatureError` | The notice could not be verified. Answer 401 and do not use it. |

## Credentials

Sign in to the merchant dashboard at
[business.scanandpay.com.au](https://business.scanandpay.com.au), open
**Settings → Integrations**, and copy:

- `Merchant ID`
- `API Base URL`
- `API Secret`
- `Webhook Secret`

Store them in environment variables — never commit them to source control.

### Webhook address & receiving payment results

To receive payment confirmations:

1. Open **Settings → Integrations → Webhook address** in the Business Portal.
2. Enter your store's public `https` address (confirmed with your passkey) and save it.
3. When a payment completes, Scan & Pay delivers a signed notification to that address. Verify each incoming webhook with `client.webhooks.verify(signature, rawBody)` before fulfilling the order.

## Production integration checklist

Use the SDK from your backend only. Your frontend can display the returned
payment URL or QR widget, but it must never receive the API Secret or Webhook
Secret.

1. **Create your local order first.** Store the cart, customer, amount,
   currency, and a durable `platformOrderId` in your own database with a
   pending payment status.
2. **Create one Scan & Pay session for that order.** Call
   `client.createSession()` from your backend. Use the same
   `platformOrderId` while the payment is open, and a new ID after it ended.
3. **Render the payment step as pending.** Show the returned payment session
   to the customer with `CheckoutWidget`, your own QR renderer, or a redirect
   to the returned pay URL. Do not send the customer to a success page yet.
4. **Expose a small status endpoint.** If you use `CheckoutWidget`, point
   `pollUrl` at your own backend endpoint. That endpoint should call
   `client.getStatus(sessionId)` and return only the public status fields your
   UI needs. The address may already have a query; `sessionId` is added to it.
5. **Set your webhook address and verify on raw bytes.** Configure your
   public `https` webhook address in the Business Portal under
   **Settings → Integrations → Webhook address** (confirmed with your
   passkey). Use `client.webhooks.verify(signature, rawBody)` before trusting
   any webhook payload. A parsed or re-serialized body will fail signature
   verification.
6. **React to our payment confirmation webhook.** Treat
   `event.status === 'confirmed'` as the signal to mark your order paid in
   your own database. The Place Order click and QR render only mean payment
   has started — money has not moved until the webhook arrives.
7. **Keep test and live credentials separate.** Use environment variables or
   your secret manager, and never commit merchant credentials into source
   control, frontend bundles, mobile apps, logs, screenshots, or support
   tickets.

Safe to share publicly: package install commands, SDK method names,
request/response fields, webhook verification rules, idempotency guidance,
test-mode behaviour, and error handling. Keep your database schema, internal
routes, cloud project names, merchant secrets, and admin tooling private.

## Integration pitfalls

Things that bite first-time integrators (we've hit each one ourselves):

1. **Create the order BEFORE minting the session.** The session binds
   to your `platformOrderId` and the webhook references the same id
   when the payment is confirmed. Persist the order in your DB
   (status `pending`) first, then call `client.createSession({...})`.
2. **Don't finalise the order on Place Order.** A common pattern in
   checkout code is a hardcoded list — "if this gateway type is one
   of these redirect gateways, defer; otherwise finalise immediately".
   If that list is missing `scanandpay`, the checkout flashes a success
   screen and the `<CheckoutWidget>` never renders. Always treat
   Scan & Pay as a deferred / async-confirmation gateway, like any
   hosted or redirect checkout — the customer needs to see the QR and
   complete the scan-and-pay in their banking app before the order
   can be considered paid.
3. **Webhook is the source of truth.** Mark the order paid only when
   the verified webhook arrives with `event.status === 'confirmed'`.
   The Place Order click on your site does NOT mean money has moved.

## Documentation

- **API reference:** https://docs.scanandpay.com.au/api/payments
- **Webhook payload + signing:** https://docs.scanandpay.com.au/api/webhooks
- **OpenAPI spec:** https://docs.scanandpay.com.au/api-spec.yaml

## Licence

Apache-2.0.
