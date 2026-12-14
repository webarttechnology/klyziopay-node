# Changelog

All notable changes to `@klyziopay/node` are listed here. The SDK follows [semantic versioning](https://semver.org/).

## Unreleased

### Added
- KlyzioPay CLI for testing webhooks on your own computer (needs the KlyzioPay API with the `/v1/webhook_listen` routes, development#88; rebuilt in development#107): `npx @klyziopay/node listen --forward-to <url> [--events <list>]` forwards test-mode webhooks to a local server, signed and unchanged, and reports each answer back; `npx @klyziopay/node trigger <event>` makes a test payment or refund event happen. Test secret keys only. Package `bin`: `klyziopay`. No new dependencies.
- Types: optional `kind` and `last_seen_at` on `WebhookEndpoint`, optional `last_response_body` and `last_response_ms` on `WebhookDelivery`.

- Webhook event types for subscriptions (KlyzioPay development#104): `subscription.created`, `.updated`, `.renewed`,
  `.past_due`, `.reactivated`, `.cancelled`, `subscription_invoice.created`, `.paid`, `.voided` (`SubscriptionWebhookEvent` / `SubscriptionInvoiceWebhookEvent` in `KlyzioPayEvent`).

- Subscriptions (needs KlyzioPay API with the public billing routes, development#103): `products.create`, `retrieve`, `update`, `list`; `prices.create`, `update`; `coupons.create`, `retrieve`, `update`, `list`; `subscriptions.create`, `retrieve`, `update`, `cancel`, `testRenew`, `list`; `subscriptionInvoices.send`, `void`. Types `Product`, `Price`, `Coupon`, `Subscription`, `SubscriptionWithDetails`, `SubscriptionInvoice` and their params. Additive, no breaking change (next release: minor).

## 0.1.0 (2026-12-08)

First version. Not published yet.

### Added

- `KlyzioPay` client: `new KlyzioPay(secretKey, { baseUrl, timeoutMs?, maxRetries?, fetch? })`. `baseUrl` is required. Validates the key (`kp_test_sk_…` / `kp_live_sk_…`) and exposes `mode`.
- Payments: `payments.create`, `payments.retrieve`, `payments.list`, `payments.refund`.
- Refunds: `refunds.retrieve`, `refunds.list`.
- Webhook endpoints: `webhookEndpoints.create`, `retrieve`, `list`, `update`, `del`, `rotateSecret`, `sendTest`, `listDeliveries`.
- Webhook deliveries: `webhookDeliveries.retry`.
- Events: `events.retrieve`, `events.list`.
- Webhook verification (Standard Webhooks): `webhooks.constructEvent`, `webhooks.verifySignature`, `webhooks.generateTestHeaders`; key-less `webhooks` export and `Webhook` class.
- `ListPromise`: await for one page (`{ data, hasMore, nextCursor }`), or `for await` / `autoPagingEach` / `autoPagingToArray` over all pages.
- Automatic `Idempotency-Key` (`sdk_<uuid>`) on every POST/PATCH, reused across retries; `{ idempotencyKey }` to set your own.
- Retries with exponential backoff and jitter on network errors, timeouts, 429, 502, 503 and 504; `Retry-After` honoured (up to 60 s).
- Typed errors: `KlyzioPayError`, `ValidationError`, `AuthenticationError`, `PermissionError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `APIError`, `ConnectionError`, `SignatureVerificationError`.
- TypeScript types for every object, param and event (`KlyzioPayEvent` narrows on `type`).
- Payments: optional `amount_refund_pending` (refunds started but not complete) and the `refund` list filter (`any`, `in_progress`, `partial`, `full`). Refunds: optional `adjusted_at` (set when the refund was taken from the merchant's next payment).
- ESM and CommonJS builds. No runtime dependencies. Node.js 22 or later.
