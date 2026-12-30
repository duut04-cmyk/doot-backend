# Shiprocket Stage 2A — remediation report

**Date (UTC):** 2026-11-14  
**Repository:** `/home/codedrill/dutt/backend`  
**Phase:** Implementation and verification only — **no** live booking, AWB, cancel, or mutating Shiprocket HTTP  
**`SHIPROCKET_BOOKING_ENABLED`:** `false` (unchanged throughout)

---

## A. Baseline Git and DB state

| Item                       | Value                                                                                                                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch                     | `integration`                                                                                                                                                                                      |
| HEAD                       | `5864426b4d505b6283973315116ecd3b697e2fcc`                                                                                                                                                         |
| Worktree                   | Prior uncommitted Shiprocket observability + new Stage 2A files (**not** reset/stashed)                                                                                                            |
| `prisma migrate status`    | Database schema up to date (22 migrations)                                                                                                                                                         |
| Feature flags (no secrets) | `NODE_ENV=development`, `SHIPROCKET_ENABLED=true`, `SHIPROCKET_BOOKING_ENABLED=false`, `SHIPROCKET_WEBHOOK_ENABLED=false`, `OPERATIONAL_POLLING_ENABLED=false`, `SHIPROCKET_PICKUP_LOCATION` unset |

**Prior failing test (before remediation):**  
`shiprocket-live-lifecycle.test.ts` → `records exchanges when recorder is active` — `AUDIT_PERSIST_FAILED` because `ProviderHttpClient` persisted audit without a mocked DB.

---

## B. Courier identifier investigation and evidence

| Question                       | Finding                                                                                 | Classification                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Endpoint                       | `GET /v1/external/courier/serviceability?...&is_new_hyperlocal=1`                       | **PASS** (code + live audit)                                               |
| Parser drops IDs?              | **No** — Zod `passthrough`; `raw` retains provider fields                               | **PASS** (inspection)                                                      |
| Live Routes A/B response       | `courier_name`, `rates`, `distance`, `etd` — **no** `courier_id` / `courier_company_id` | **FAIL** (runtime evidence in `SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json`) |
| Panel fixture                  | `hyperlocal-serviceability-panel-example.json` matches live Quick shape                 | **PASS**                                                                   |
| Alternate booking flow in code | Standard adhoc + `POST /v1/external/courier/assign/awb` with `courier_id`               | **PASS** (documented)                                                      |
| Shiprocket Quick without ID    | Cannot call assign safely                                                               | **FAIL** (API contract gap)                                                |

**Remediation implemented (fail-closed):**

- `shiprocket-hyperlocal-booking-eligibility.ts` — `isShiprocketHyperlocalRateBookable()`
- Orchestration `buildOutcome` adds `SHIPROCKET_COURIER_ID_UNAVAILABLE` when quote is serviceable but id missing
- Fixture `hyperlocal-serviceability-live-quick-route-a.json` + parser/eligibility tests

**Not done (by design):** No hardcoded courier id; no booking/AWB calls to experiment.

**Vendor action required:** Confirm with Shiprocket how to obtain `courier_id` for Quick hyperlocal or which assign API applies.

---

## C. Pickup-location configuration

| Item                                | Classification                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| Source                              | `SHIPROCKET_PICKUP_LOCATION` env — **exact panel label**; no list API in Doot                     | **PASS** (documented)  |
| Fail-fast                           | `requireShiprocketPickupLocationForBooking()` / `assertShiprocketPickupLocationForAdhocPayload()` | **PASS** (code)        |
| Env validation when booking enabled | Zod requires pickup location                                                                      | **PASS** (existing)    |
| Startup hint                        | `shiprocket_pickup_location_not_configured` warn when Shiprocket enabled                          | **PARTIAL** (log only) |

---

## D. Contact validation changes

| Behavior                                                                   | Classification   |
| -------------------------------------------------------------------------- | ---------------- |
| New flag `SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE` (default **false**)     | **PASS**         |
| Override only if `development` + flag true + **not** `apiv2.shiprocket.in` | **PASS**         |
| Zod rejects override on live host or non-development                       | **PASS**         |
| `NODE_ENV=development` alone no longer replaces phones on live host        | **PASS**         |
| Request/DB contact fields not mutated                                      | **PASS** (tests) |

---

## E. Webhook readiness

| Item                                              | Classification                     |
| ------------------------------------------------- | ---------------------------------- |
| Ingress persistence, auth fail, idempotency       | **PASS** (code + tests; unchanged) |
| `SHIPROCKET_WEBHOOK_ENABLED=false` in current env | **PARTIAL** — ops config required  |
| Live webhook test sent                            | **Not run** (safety)               |

---

## F. Polling readiness

| Item                                       | Classification                                   |
| ------------------------------------------ | ------------------------------------------------ |
| `OperationalPollingService` implementation | **PASS** (code)                                  |
| `OPERATIONAL_POLLING_ENABLED=false`        | **PARTIAL**                                      |
| Duplicate/stale handling tests             | **PASS** (`operational-refresh.service.test.ts`) |

**Startup:** `shiprocket_tracking_ingestion_disabled` when Shiprocket enabled but both webhook and polling off.

---

## G. Realtime publication readiness

| Item                       | Classification                                   |
| -------------------------- | ------------------------------------------------ |
| WebSocket/SSE publisher    | **DEFERRED** — not in repo                       |
| `TrackingPublicationEvent` | Records `SKIPPED_NOT_CONFIGURED` / `FAILED` only | **PASS** (honest) |

---

## H. Lifecycle audit failure resolution

| Item       | Classification                                                                      |
| ---------- | ----------------------------------------------------------------------------------- |
| Root cause | Successful `createBooking` HTTP + audit `persisted: false` → `AUDIT_PERSIST_FAILED` | **PASS** (intended safety) |
| Fix        | Mock `providerApiCallService.persist` in artifact test                              | **PASS**                   |
| New test   | `throws AUDIT_PERSIST_FAILED when createBooking succeeds but audit insert fails`    | **PASS**                   |

---

## I. Files changed (Stage 2A)

**New**

- `src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts`
- `src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts`
- `src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts`
- `tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json`
- `tests/shiprocket-hyperlocal-booking-eligibility.test.ts`
- `docs/SHIPROCKET-STAGE2A-REMEDIATION-REPORT.md`

**Modified**

- `src/config/env.ts` — `SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE` + validation
- `src/modules/orchestration/orchestration.constants.ts` — exclusion reason
- `src/modules/orchestration/orchestration.provider-evaluation.ts` — bookability gate
- `src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts` — contact override policy
- `src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts` — pickup helper
- `src/modules/provider/adapters/bootstrap.ts` — operational readiness log
- `.env.example` — pickup location + dev override docs
- Tests: contact-phone, parser, lifecycle, env config, provider-http-client-artifacts

---

## J. Tests executed

```bash
npm run typecheck   # pass
npx vitest run <14 Shiprocket/ops/env files listed in session>  # 115 passed, 0 failed
```

**Not run:** `verify:shiprocket-live-lifecycle`, any live booking script.

---

## K. Remaining blockers

| ID  | Blocker                                                                                                                  | Severity     |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------------ |
| 1   | Live **Shiprocket Quick** serviceability omits `courier_id` — quotes marked **not bookable** until vendor path confirmed | **P0**       |
| 2   | `SHIPROCKET_PICKUP_LOCATION` must be set from Shiprocket panel before booking                                            | **P0** (ops) |
| 3   | Enable **webhook and/or polling** for production tracking                                                                | **P1** (ops) |
| 4   | Realtime customer/admin push                                                                                             | **DEFERRED** |
| 5   | Confirm Shiprocket debit/cancel wallet rules on first controlled book                                                    | **P1**       |

---

## L. Required deployment configuration (before booking)

```env
SHIPROCKET_BOOKING_ENABLED=false   # until explicit Stage 2 approval
SHIPROCKET_PICKUP_LOCATION=<exact panel label>
SHIPROCKET_WEBHOOK_ENABLED=true
SHIPROCKET_WEBHOOK_TOKEN=<secret>
# and/or
OPERATIONAL_POLLING_ENABLED=true
# For local sandbox phone override only:
SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE=true
SHIPROCKET_API_BASE_URL=https://api-sandbox.shiprocket.in
# Never set dev override with apiv2.shiprocket.in
```

Use `NODE_ENV=production` (or equivalent) with real customer phones for controlled live shipment — not dev override on live host.

---

## M. Recommended next verification steps

1. **Shiprocket support / docs** — Quick hyperlocal `courier_id` or alternate AWB flow.
2. **Final pre-booking audit** (read-only + config check) after P0 vendor answer.
3. Set pickup location; enable one tracking path; re-run route quote test to confirm orchestration marks Quick as **INELIGIBLE** with `SHIPROCKET_COURIER_ID_UNAVAILABLE` until id is present.
4. Optional: sandbox booking with rates that include `courier_company_id` (fixture three-couriers shape) — **only** after explicit Stage 2 approval.

---

## Final verdict

### **PARTIALLY READY FOR FINAL PRE-BOOKING AUDIT**

| Criterion                              | Status             |
| -------------------------------------- | ------------------ |
| Code fails closed without courier id   | **PASS**           |
| Contact / pickup safety improved       | **PASS**           |
| Tracking ingestion documented + warned | **PARTIAL**        |
| Live Quick bookable end-to-end         | **FAIL** (API gap) |
| Realtime tracking                      | **DEFERRED**       |

**NOT READY** for a chargeable live shipment until Shiprocket confirms assign identifiers or an approved alternate flow.

**Mandatory stop:** No Stage 2 booking executed. Await explicit user approval.
