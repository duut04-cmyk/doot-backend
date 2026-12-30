# Shiprocket Stage 2 readiness audit

**Audit date (UTC):** 2026-11-14  
**Repository:** `/home/codedrill/dutt/backend`  
**Mode:** Audit only — **no** live order, AWB, pickup, cancel, or wallet mutation  
**`SHIPROCKET_BOOKING_ENABLED`:** `false` (unchanged)

---

## A. Executive verdict

### **NOT READY FOR CONTROLLED STAGE 2**

One controlled live shipment **cannot** be safely authorized until critical gaps are closed (especially **live hyperlocal `courier_id`**, **booking environment/config**, and **operational tracking path**).

| Dimension                            | Verdict                        |
| ------------------------------------ | ------------------------------ |
| Read-only live integration (Stage 1) | Ready                          |
| First chargeable booking + AWB       | **Not ready**                  |
| Customer realtime tracking           | **Not implemented** (deferred) |

**Can one controlled live shipment be safely authorized?** **No**, not with current live quote metadata and environment settings.

---

## B. Git and migration state

| Item                    | Value                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Branch                  | `integration`                                                                                                           |
| HEAD                    | `5864426b4d505b6283973315116ecd3b697e2fcc`                                                                              |
| Recent commits          | `5864426` resolve auth issue; `dfa8490` admin session; `6a53b4d` admin-panel test                                       |
| Worktree                | Uncommitted Shiprocket observability (schema, migrations, audit, webhooks, scripts, docs) — **preserved**, not reverted |
| `prisma migrate status` | **Database schema is up to date** (22 migrations)                                                                       |

### Feature flags (no secrets)

| Flag                                 | Current                |
| ------------------------------------ | ---------------------- |
| `NODE_ENV`                           | `development`          |
| `SHIPROCKET_ENABLED`                 | `true`                 |
| `SHIPROCKET_BOOKING_ENABLED`         | `false`                |
| `SHIPROCKET_WEBHOOK_ENABLED`         | `false`                |
| `OPERATIONAL_POLLING_ENABLED`        | `false`                |
| `SHIPROCKET_PICKUP_LOCATION`         | **unset**              |
| `TRACKING_WEBSOCKET_PUBLISH_ENABLED` | unset (defaults false) |

---

## C. Stage 1 route evidence

Sources: `docs/SHIPROCKET-LIVE-PREFLIGHT-REPORT.md`, `docs/SHIPROCKET-LIVE-ROUTE-COMPARISON-REPORT.md`, `docs/SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json`.

**Evidence type:** Runtime (read-only), 2026-11-14. Not re-run for this audit.

### Route A — Chandigarh Sector 17 → Panchkula Sector 8

| Check                               | Evidence                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| PINs (reverse geocode → Shiprocket) | **160017 → 134109**                                                            |
| Quote                               | **INR 121**                                                                    |
| ETA (normalized)                    | **14** minutes                                                                 |
| Courier                             | Shiprocket Quick (single option)                                               |
| Serviceability audit IDs            | `0f67afd2-3231-4158-9368-43a62c487414`, `b629f483-01d6-4ffd-9fe1-7d088e472224` |
| Normalized vs provider              | `responsePayload.data[0].rates === 121` matches probe/orchestration            |

### Route B — Mohali Sector 70 → Chandigarh Sector 22

| Check                    | Evidence                                                                       |
| ------------------------ | ------------------------------------------------------------------------------ |
| PINs                     | **160071 → 160022**                                                            |
| Quote                    | **INR 105**                                                                    |
| ETA                      | **14** minutes                                                                 |
| Serviceability audit IDs | `af755cd3-e762-4129-9f74-27855e8e8ff5`, `032ab4bb-a100-4db4-80e8-535fb90bbdf3` |
| Normalized vs provider   | `rates === 105` matches probe                                                  |

### Stage 1 preflight (Delhi/Noida fixture)

| Check                         | Evidence                   |
| ----------------------------- | -------------------------- |
| Wallet baseline (historical)  | INR **500**, after Δ **0** |
| Auth + wallet + quote audited | 5× `ProviderApiCall`       |

### Critical quote-metadata finding (runtime)

Live sanitized serviceability responses for Routes A/B include `courier_name`, `rates`, `distance`, `etd` — **no `courier_id` or `courier_company_id`**. Normalized `providerQuoteId` is `"Shiprocket Quick-0"` (non-numeric). See section **D/E**.

---

## D. Booking payload readiness — **PARTIAL**

**Inspection:** `shiprocket-booking-payload.ts`, `booking.service.ts`, `booking.quote-snapshot.ts`.

### Field mapping (Shiprocket adhoc)

| Shiprocket field                       | Doot source                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `order_id`                             | External id from delivery reference / idempotency                                                                                     |
| `pickup_location`                      | `SHIPROCKET_PICKUP_LOCATION` (env)                                                                                                    |
| Billing / shipping names, addresses    | `BookingRequest.pickup` / `drop`                                                                                                      |
| `billing_pincode` / `shipping_pincode` | Metadata `shiprocketPickupPostcode` / `shiprocketDeliveryPostcode` (from geocode at quote)                                            |
| Cities / states                        | Metadata `shiprocketPickupCity/State`, `shiprocketDeliveryCity/State`                                                                 |
| `billing_email`                        | Metadata `shiprocketBillingEmail` (required strict live)                                                                              |
| `billing_phone` / `shipping_phone`     | `resolveShiprocketBookingContactPhones()` — **development replaces both with test MSISDN**; production uses validated customer phones |
| `sub_total` / line `selling_price`     | Provider rate from `shiprocketHyperlocalRate` — **not** customer Cashfree amount                                                      |
| `payment_method`                       | `"Prepaid"`                                                                                                                           |
| Weight / dimensions                    | `BookingRequest.package`                                                                                                              |

### Verified (code)

| #   | Requirement                                                   | Classification                                                      |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | Addresses from request + metadata                             | **PASS** (code)                                                     |
| 2   | Contact mapping                                               | **PARTIAL** (dev override)                                          |
| 3   | Dev phone override only in development                        | **PASS** (code); **FAIL** for live ops while `NODE_ENV=development` |
| 4   | Prod/test validated phones                                    | **PASS** (code); not live-verified                                  |
| 5   | Customer DB contacts not overwritten                          | **PASS**                                                            |
| 6   | Customer payment ≠ provider `sub_total`                       | **PASS**                                                            |
| 7   | Duplicate booking idempotency (order show + channel order id) | **PARTIAL** (code + unit tests)                                     |
| 8   | Audit persist failure blocks blind retry on create/cancel     | **PASS** (`AUDIT_PERSIST_FAILED`)                                   |

---

## E. Courier assignment / AWB — **PARTIAL**

**Inspection:** `shiprocket-booking.service.ts`, `shiprocket-metadata.util.ts`.

| Step                           | Behavior                             | Classification                              |
| ------------------------------ | ------------------------------------ | ------------------------------------------- |
| `GET order/show` before create | Recover existing order by channel id | **PASS** (code)                             |
| `POST orders/create/adhoc`     | Create shipment                      | **PARTIAL** (not live-proven on Routes A/B) |
| `POST courier/assign/awb`      | Requires numeric `courier_id`        | **PARTIAL**                                 |
| AWB persistence                | `NormalizedBookingResult.metadata`   | **PASS** (code)                             |
| Assign failure                 | `UNKNOWN` with order/shipment ids    | **PASS** (code)                             |

### **FAIL — live courier id**

`requireShiprocketCourierId()` needs `courier_id` / `courier_company_id` in `shiprocketHyperlocalRate` or numeric `providerQuoteId`. Live routes lack IDs; booking would fail validation **before** assign.

---

## F. Tracking readiness — **PARTIAL**

| Capability                       | Classification                                               |
| -------------------------------- | ------------------------------------------------------------ |
| `getTracking` / parse in adapter | **PASS** (code + parser tests)                               |
| Operational polling              | **PARTIAL** — disabled (`OPERATIONAL_POLLING_ENABLED=false`) |
| Live polling evidence            | **FAIL** — none                                              |

---

## G. Webhook readiness — **PARTIAL**

**Inspection:** `shiprocket-provider-webhook.service.ts`, ingress tests.

| #   | Requirement                                   | Classification                           |
| --- | --------------------------------------------- | ---------------------------------------- |
| 1   | Invalid auth cannot drive delivery state      | **PASS** (ingress + 401; auth fail rows) |
| 2   | Persist before business logic (incl. ingress) | **PASS** (code + ingress tests)          |
| 3   | Duplicate `providerEventKey`                  | **PASS** (repository)                    |
| 4   | Unknown / unmatched events                    | **PASS** (IGNORED, 200)                  |
| 5   | Retry / reconcile path                        | **PARTIAL** (docs + ops)                 |
| 6   | Polling vs webhook conflict                   | **PARTIAL** (not live-verified)          |
| 7   | Correlation with delivery + SR ids            | **PASS** (code)                          |

**Env:** `SHIPROCKET_WEBHOOK_ENABLED=false` — live ingress **off**.

---

## H. Realtime publication — **DEFERRED** (blocker for “live UX”, not for silent ops)

**Inspection:** `tracking-publication.service.ts`.

- No WebSocket/SSE publisher implemented.
- Records `SKIPPED_NOT_CONFIGURED` or `FAILED` in `TrackingPublicationEvent`.
- **Do not** treat as customer-visible realtime tracking.

| Classification | **DEFERRED** / operator-visible **FAIL** for push |

---

## I. Cancellation and reconciliation — **PARTIAL**

**Inspection:** `shiprocket-lifecycle.service.ts`, `shiprocket-cancel.reconcile.ts`, README.

| Item                               | Classification               |
| ---------------------------------- | ---------------------------- |
| Pre-cancel order show              | **PASS** (code)              |
| Idempotent already-cancelled       | **PASS** (code)              |
| Separate from Cashfree refund      | **PASS** (code + docs)       |
| Shiprocket wallet credit on cancel | **UNKNOWN** (not asserted)   |
| Live cancel execution              | **Not run** (audit boundary) |

---

## J. Financial exposure and wallet — **PARTIAL**

| Item                         | Evidence                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| Wallet read API              | Stage 1: INR 500, Δ 0 (**historical only**)                                             |
| Quote amounts (Routes A/B)   | INR 121, INR 105 provider freight                                                       |
| Customer price               | Quote snapshot + platform fee (`customer-delivery-pricing`) — separate from `sub_total` |
| One booking exposure (known) | ≈ **INR 105–121** provider wallet debit (quote-based estimate)                          |
| Unknown                      | Actual debit rules, taxes, RTO, cancel credit                                           |

**No** financial mutation APIs called in this audit.

---

## K. Database observability — **PASS** (code) / **PARTIAL** (runtime)

| Model                      | Purpose                   | Classification                                   |
| -------------------------- | ------------------------- | ------------------------------------------------ |
| `ProviderApiCall`          | All HTTP audit            | **PASS** — live quote rows exist                 |
| `ProviderWebhookEvent`     | Webhooks + ingress        | **PASS** (code); few/no live rows while disabled |
| `TrackingPublicationEvent` | Publish outcome           | **PASS** (schema); skip/fail only                |
| Redaction                  | tokens, passwords, phones | **PASS** (tests + spot check Stage 1)            |

Reconstruction after booking: **designed** for quote/book/cancel/AWB; **unproven** for book/AWB on live host.

---

## L. Test evidence

### Commands run (2026-11-14)

```bash
npm run typecheck                    # pass
npx vitest run <11 Shiprocket files> # 94 pass, 1 fail
npx vitest run orchestration.scoring + fallback-policy  # 7 pass
```

### Shiprocket subset

| Result        | Detail                                                                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **94 passed** | booking, payload, contact-phone, webhook ingress, provider-api-call, cancel, reconcile, hyperlocal, provider-webhook service, etc.                                                                              |
| **1 failed**  | `shiprocket-live-lifecycle.test.ts` → `records exchanges when recorder is active` — `AUDIT_PERSIST_FAILED` when audit mock does not persist (aligns with production safety behavior; test may need mock update) |

### Not run (would touch live booking)

- `npm run verify:shiprocket-live-lifecycle`

---

## M. Blockers and recommended fixes

| Priority | Blocker                                        | Classification             | Recommended fix                                                                                                                |
| -------- | ---------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **P0**   | No `courier_id` on live hyperlocal quotes      | **FAIL**                   | Confirm Shiprocket contract; map id from raw response or alternative assign API; store on quote metadata; add live parser test |
| **P0**   | `SHIPROCKET_PICKUP_LOCATION` unset             | **FAIL**                   | Set to exact live panel pickup location name before `BOOKING_ENABLED=true`                                                     |
| **P1**   | `NODE_ENV=development` + dev phone override    | **FAIL** for real contacts | Use `production` (or policy) for controlled live shipment                                                                      |
| **P1**   | Webhooks disabled                              | **PARTIAL**                | Enable + stable URL/secret; verify one ingress row                                                                             |
| **P1**   | Polling disabled                               | **PARTIAL**                | Enable ops polling or accept webhook-only risk                                                                                 |
| **P2**   | No realtime publisher                          | **DEFERRED**               | Document ops/manual tracking; implement publisher later                                                                        |
| **P2**   | `shiprocket-live-lifecycle` artifact test fail | **PARTIAL**                | Fix test mocks for audit persistence                                                                                           |
| **P2**   | Supabase backup not auto-verified (Stage 1)    | **PARTIAL**                | Manual snapshot before first book                                                                                              |

---

## N. First controlled live shipment execution plan

1. Resolve **P0** courier id on a rehearsal quote (same route as production test).
2. Configure **`SHIPROCKET_PICKUP_LOCATION`**, snapshot DB.
3. Run with **`NODE_ENV=production`** (or explicit non-dev phone policy).
4. Enable **`SHIPROCKET_BOOKING_ENABLED=true`** only with lifecycle confirmation guards and explicit human approval.
5. Enable **`SHIPROCKET_WEBHOOK_ENABLED`** or **`OPERATIONAL_POLLING_ENABLED`** for tracking.
6. Single delivery: Route A or B, 1 kg prepaid, trace `correlationReference` in `ProviderApiCall` + `ProviderBooking`.
7. Post-check: wallet delta, AWB in DB, tracking point; document orphan recovery if `UNKNOWN`.
8. Accept no customer WebSocket updates until publisher exists.

---

## O. Files touched by this audit

| File                                        | Change                      |
| ------------------------------------------- | --------------------------- |
| `docs/SHIPROCKET-STAGE2-READINESS-AUDIT.md` | **Created** (this document) |

No application code or flags changed. No Shiprocket mutations.

---

## P. Mandatory stop

**Stage 2 not executed.** No order, AWB, pickup, or cancel.

**Final verdict:** **NOT READY FOR CONTROLLED STAGE 2**

**Critical blockers:** Live **courier id** missing from quote metadata; **pickup location** unset; **development** env unsuitable for real contact phones; **webhooks/polling** off for operations.

Wait for explicit approval before any chargeable Shiprocket operation.
