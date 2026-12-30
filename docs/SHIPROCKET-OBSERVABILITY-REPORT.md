# Shiprocket observability implementation report

**Date:** 2026-11-14  
**Repository:** `/home/codedrill/dutt/backend`  
**Git (start):** branch `integration`, HEAD `5864426` — _resolve the authentication issue_, clean working tree.

## 1. Files changed (summary)

| Area             | New / updated                                                                                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema           | `prisma/schema.prisma`, migration `20261114120000_provider_api_audit_observability`                                                                                                                                        |
| API audit        | `provider-api-call.repository.ts`, `provider-api-call.service.ts`, `provider-http-audit-context.ts`, `provider-api-redaction.ts`, `provider-api-extract-ids.ts`, `provider-http-client.ts`, `provider-adapter-executor.ts` |
| Webhooks         | `shiprocket-provider-webhook.service.ts`, `provider.webhook.repository.ts`, `provider.webhook.types.ts`                                                                                                                    |
| Balance          | `shiprocket-account.service.ts`, `shiprocket.constants.ts`, `shiprocket-provider.adapter.ts` (health check)                                                                                                                |
| Tracking publish | `tracking-publication.service.ts`, `tracking.service.ts`, `env.ts` (`TRACKING_WEBSOCKET_PUBLISH_ENABLED`)                                                                                                                  |
| Tests            | `provider-api-call.service.test.ts`, `shiprocket-webhook-ingress.test.ts`                                                                                                                                                  |
| Artifacts        | `shiprocket-live-lifecycle-artifacts.ts` (reuses shared redaction)                                                                                                                                                         |

Cashfree / customer / admin code: **unchanged**.

## 2. Database schema

### `ProviderApiCall`

Persistent audit for every Shiprocket HTTP exchange (success, HTTP error, timeout, network/parse failure):

- Operation, method, path, sanitized request/response JSON, HTTP status, outcome, duration, `correlationId`
- Optional `deliveryId`, `providerOrderId`, `providerShipmentId`, `providerAwb`
- `auditPersisted` / `auditPersistError` when insert fails

### `ProviderWebhookEvent` (extended)

- `deliveryId`, `correlationId`, `processingAttempts`
- Ingress rows: `INGRESS_AUTH_FAILED`, `INGRESS_MALFORMED_JSON`, `INGRESS_OVERSIZE`, `INGRESS_REJECTED`, etc.
- Auth failures stored with `signatureVerified = false` and **no** delivery lifecycle updates

### `TrackingPublicationEvent`

Records WebSocket (or future) publish outcome per tracking point — today always `SKIPPED_NOT_CONFIGURED` unless `TRACKING_WEBSOCKET_PUBLISH_ENABLED=true` (still no live publisher).

## 3. API audit behaviour

- All Shiprocket calls through `ProviderHttpClient` write to `ProviderApiCall` (plus optional filesystem recorder when live lifecycle script is active).
- Sanitization shared with lifecycle artifacts (tokens, passwords, OTP keys, masked phones).
- `runWithProviderHttpAudit` sets `deliveryId` from adapter payloads (booking, quote, serviceability, cancellation).
- If **createBooking** or **cancelBooking** succeeds at HTTP level but Postgres audit insert fails → **non-retryable** `ProviderAdapterError` with `AUDIT_PERSIST_FAILED` (reconcile before retry).

## 4. Webhook behaviour

Ingress order:

1. Size check → persist → 413
2. Auth check → persist → 401 (unauthenticated body never drives lifecycle)
3. JSON parse → persist → 400
4. Normalize reject → persist → 400
5. Existing receive → lease → process → `TrackingPoint` + `TrackingPublicationEvent`

## 5. Wallet balance

- `GET /v1/external/account/details/wallet-balance` via `ShiprocketAccountService`
- Invoked from Shiprocket `healthCheck` after token validation (audited like any HTTP call)
- **Not** equivalent to Doot/Cashfree customer refund

## 6. WebSocket

- **No** existing WebSocket/SSE server in this repo
- `TrackingPublicationService` persists outcome; real-time push is **not** implemented
- Do not treat `TrackingPoint` creation as WebSocket delivery

## 7. Sandbox lifecycle (not executed)

**Stopped before booking:**

| Blocker   | Detail                                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Host      | `.env` has `SHIPROCKET_API_BASE_URL=https://apiv2.shiprocket.in` (production), not `api-sandbox.shiprocket.in`                                   |
| Migration | `prisma migrate deploy` failed: DB pooler `ENOTFOUND` — tables may be missing until migration runs                                               |
| OTP / SMS | In `NODE_ENV=development`, Shiprocket adhoc payload uses `8699486836` for billing/shipping phones (outbound only); sandbox run not executed here |

To verify safely: point base URL at sandbox (if your account supports it), apply migration, run `npm run verify:shiprocket-live-lifecycle` with existing guards and **do not** use production host without explicit confirmations.

## 8. SQL evidence (read-only templates)

Replace `:delivery_id` with the test delivery UUID.

```sql
-- API audit timeline
SELECT "createdAt", operation, "endpointPath", "httpStatus", outcome, success,
       "correlationId", "providerOrderId", "providerAwb"
FROM "ProviderApiCall"
WHERE "deliveryId" = :delivery_id
ORDER BY "createdAt";

-- Webhooks (including ingress)
SELECT "receivedAt", "eventType", "signatureVerified", "processingStatus",
       "processingAttempts", "correlationId", "processingError"
FROM "ProviderWebhookEvent"
WHERE "deliveryId" = :delivery_id
   OR "correlationId" IN (
     SELECT "correlationId" FROM "ProviderApiCall" WHERE "deliveryId" = :delivery_id
   )
ORDER BY "receivedAt";

-- Tracking + publication
SELECT tp."createdAt", tp."providerStatus", tp.source
FROM "TrackingPoint" tp
WHERE tp."deliveryId" = :delivery_id
ORDER BY tp."createdAt";

SELECT "createdAt", channel, status, "errorMessage"
FROM "TrackingPublicationEvent"
WHERE "deliveryId" = :delivery_id
ORDER BY "createdAt";
```

## 9. Automated tests

Run locally:

```bash
npx vitest run tests/provider-api-call.service.test.ts tests/shiprocket-webhook-ingress.test.ts tests/provider-http-client-artifacts.test.ts
npx tsc -p tsconfig.json --noEmit
npx prisma validate
```

Full `vitest run` recommended before release after `prisma migrate deploy` succeeds.

## 10. Outstanding limitations

- WebSocket publisher not built (durable skip/fail records only)
- Shiprocket wallet/refund passbook not wired to customer refunds (by design)
- Production API host in local `.env` — lifecycle must not run blindly
- DB migration must be applied for audit tables to exist in Postgres

## 11. Final verdict

**PARTIALLY READY**

- **Ready:** Centralized Postgres API auditing, ingress webhook persistence, balance client, cancellation HTTP still audited, publication outcome logging, tests for core new behaviour.
- **Not verified end-to-end:** Full sandbox lifecycle, live webhooks, OTP/SMS evidence, SQL timeline on a real test delivery (blocked by host + DB migration).

Do **not** mark **READY** until sandbox (or explicitly approved) lifecycle completes with populated `ProviderApiCall`, `ProviderWebhookEvent`, and `TrackingPublicationEvent` rows for one delivery.
