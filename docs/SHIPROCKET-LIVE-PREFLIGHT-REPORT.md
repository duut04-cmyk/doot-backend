# Shiprocket live — Stage 1 preflight report

**Date (UTC):** 2026-11-14  
**Repository:** `/home/codedrill/dutt/backend`  
**Runner:** `npx tsx scripts/shiprocket-live-stage1-preflight.ts`  
**Stage 1 run id:** `339a711c`  
**Correlation prefix:** `shiprocket-stage1-preflight-339a711c`

---

## A. Git and environment state

| Item                         | Value                                                                                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch                       | `integration`                                                                                                                                                                                                                          |
| HEAD                         | `5864426b4d505b6283973315116ecd3b697e2fcc` (`resolve the authentication issue`)                                                                                                                                                        |
| Worktree                     | Uncommitted Shiprocket observability work (schema, migration, provider audit modules, tests, docs). No files were reverted or discarded for this preflight.                                                                            |
| `NODE_ENV`                   | `development`                                                                                                                                                                                                                          |
| Shiprocket API host          | `https://apiv2.shiprocket.in` → **live production** host (`apiv2.shiprocket.in`)                                                                                                                                                       |
| `SHIPROCKET_ENABLED`         | `true`                                                                                                                                                                                                                                 |
| `SHIPROCKET_BOOKING_ENABLED` | `false` (unchanged)                                                                                                                                                                                                                    |
| `SHIPROCKET_WEBHOOK_ENABLED` | `false`                                                                                                                                                                                                                                |
| Database                     | Supabase PostgreSQL, region **ap-northeast-2**, pooler host `aws-0-ap-northeast-2.pooler.supabase.com:5432` (session pooler). Project user prefix `postgres.yihtamqy…` (full ref not logged).                                          |
| Connection types             | `DATABASE_URL` and `DIRECT_URL` both use the **same pooler** endpoint (not the dedicated `db.<ref>.supabase.co` direct host). Migrations succeeded via pooler in this session; direct URL was **not** changed per safety instructions. |
| Unused env                   | `SHIPROCKET_API_SERVICEABILITY_URL` is set in `.env` but **not read by application code**; hyperlocal calls use `SHIPROCKET_API_BASE_URL`.                                                                                             |

**Secrets:** No credentials, tokens, connection strings, or raw PII appear in this document.

---

## B. Database target and migration evidence

### Migration inspection

| Migration                                          | Purpose                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20261031060303_add_provider_accounting`           | Provider accounting domain (was pending before this run; applied as part of deploy chain).                                                          |
| `20261114120000_provider_api_audit_observability`  | `ProviderApiCall`, `TrackingPublicationEvent`, enums, `ProviderWebhookEvent` extensions — matches `prisma/schema.prisma`.                           |
| `20261114140000_provider_api_call_webhook_ingress` | Empty DDL placeholder (ingress uses columns from `20261114120000`). Added `migration.sql` because the folder was missing a file and blocked deploy. |

### Backup / snapshot

- **Not verified programmatically.** Supabase dashboard snapshot/PITR should be confirmed by an operator before Stage 2 chargeable operations.

### Deploy results

```text
npx prisma migrate deploy  → all 22 migrations applied
npx prisma migrate status  → Database schema is up to date
npx prisma validate        → schema valid
```

### Schema objects verified (PostgreSQL)

| Check                                                                    | Result                                                                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tables `ProviderApiCall`, `TrackingPublicationEvent`                     | Present                                                                                                                                          |
| Indexes on `ProviderApiCall`                                             | `ProviderApiCall_pkey`, `_providerCode_idx`, `_correlationId_idx`, `_deliveryId_idx`, `_providerOrderId_idx`, `_createdAt_idx`, `_operation_idx` |
| Enum `ProviderApiCallOutcome`                                            | Present                                                                                                                                          |
| `ProviderWebhookEvent.deliveryId`, `correlationId`, `processingAttempts` | Present (nullable / default 0)                                                                                                                   |

### Evidence SQL (templates)

```sql
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN ('ProviderApiCall', 'TrackingPublicationEvent');

SELECT indexname FROM pg_indexes WHERE tablename = 'ProviderApiCall';

SELECT COUNT(*) FROM "ProviderApiCall"
WHERE "providerCode" = 'SHIPROCKET'
  AND "correlationId" LIKE 'shiprocket-stage1-preflight%';
```

**Observed:** table/index checks succeeded; Stage 1 audit row count = **5**.

---

## C. Booking safety verification

| Guard                              | Status                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `SHIPROCKET_ENABLED=true`          | Asserted at startup                                                                                        |
| `SHIPROCKET_BOOKING_ENABLED=false` | Asserted; not modified                                                                                     |
| Production host only               | `assertShiprocketProductionBaseUrl` on `SHIPROCKET_API_BASE_URL`                                           |
| HTTP guard                         | Wrapped `fetch` blocks non-GET/HEAD requests whose URL contains order/AWB/cancel/pickup/manifest fragments |
| Mutating requests during run       | **0** blocked (none attempted)                                                                             |
| Quote/serviceability path          | `GET /v1/external/courier/serviceability` only (no order create path)                                      |

Lifecycle runner **not** used (`runShiprocketLiveLifecyclePreflight` requires `SHIPROCKET_BOOKING_ENABLED=true` for booking).

---

## D. Authentication evidence

| Item                         | Result                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| HTTP                         | `POST /v1/external/auth/login` → **200**                                                                   |
| Encrypted token row          | `ProviderAuthToken` present; ciphertext + IV + auth tag                                                    |
| Token expiry (persisted)     | `2026-11-24T14:49:32.000Z`                                                                                 |
| Console / report             | No bearer token or password printed                                                                        |
| Audit record                 | `ProviderApiCall` id `b88e3c7c-cc8e-4047-97ca-10a404dcba7d`, operation `healthCheck`, correlation `…-auth` |
| Request payload sanitization | `password` field value **`[REDACTED]`** in Postgres (key name remains)                                     |

---

## E. Wallet baseline and after-check

|             | Timestamp (UTC)          | Currency | Balance (INR) |
| ----------- | ------------------------ | -------- | ------------- |
| Baseline    | 2026-11-14T14:49:34.583Z | INR      | **500**       |
| After-check | 2026-11-14T14:49:36.596Z | INR      | **500**       |
| **Delta**   |                          |          | **0**         |

Audit ids: baseline `00922e1b-a933-4fe4-add0-30c0483a57a0`, after `ddbb4a01-166a-4649-a078-91a17154e7a2` (`GET …/wallet-balance`, HTTP 200).

---

## F. Serviceability and quote results

### Route fixture

Documented test route (same coordinates as `ephemeral-shiprocket-runtime-verify.ts`):

- Pickup text: Connaught Place, New Delhi **110001** (lat 28.6139, lon 77.209)
- Drop text: Noida Sector 18 vicinity, **110020** (lat 28.5355, lon 77.391)
- Package: 0.5 kg PARCEL

**Geocoding substitution:** Google reverse geocoding resolved:

- Pickup postcode **110011** (not 110001)
- Delivery postcode **201304** (not 110020)

Shiprocket was called with the **geocoded** postcodes (application behaviour).

### Provider outcome

| Signal                   | Value                                                                             |
| ------------------------ | --------------------------------------------------------------------------------- |
| Serviceable              | `true`                                                                            |
| Hyperlocal candidates    | **1**                                                                             |
| Normalized quote (probe) | **INR 358**, ETA **14** minutes                                                   |
| HTTP                     | `GET …/courier/serviceability` → **200** (two calls: `fetchRates` + `probeQuote`) |

Audit ids: `d53ab8a7-3588-467d-b571-15281445510c`, `246a3516-268f-46b3-9157-11012cda8a49`.

---

## G. Doot orchestration selection

Single eligible hyperlocal candidate scored with `scoreEligibleEvaluations` + `compareScoredEvaluations` (same scoring module as production orchestration).

| Winner     | Score | Price (INR) | ETA (min) |
| ---------- | ----: | ----------: | --------: |
| `stage1-0` |   100 |         358 |        14 |

---

## H. ProviderApiCall audit and redaction

| HTTP operation             | Audit rows | HTTP status | Outcome |
| -------------------------- | ---------- | ----------- | ------- |
| Auth login                 | 1          | 200         | success |
| Wallet balance             | 2          | 200         | success |
| Serviceability / quote GET | 2          | 200         | success |
| **Total Stage 1**          | **5**      |             |         |

**Redaction:** Login request stores redacted secrets; no JWT-like token in stored response bodies for sampled rows. Automated scan flagged the JSON key name `password` on the login row (value is `[REDACTED]`). No plaintext shiprocket password, bearer token, or OTP in sampled payloads. Authorization headers are not persisted in JSON bodies.

**Application logs:** Pino `provider_http_response` lines include path and status only (no tokens).

---

## I. Blockers, risks, and final verdict

### Safety confirmation (Stage 1)

| Check                                        | Confirmed               |
| -------------------------------------------- | ----------------------- |
| No Shiprocket order created                  | Yes                     |
| No AWB / courier assignment                  | Yes                     |
| No cancellation                              | Yes                     |
| No intentional wallet debit / booking charge | Yes (balance unchanged) |
| Booking flag remained disabled               | Yes                     |

### Risks / follow-ups

1. **Backup not auto-verified** — confirm Supabase snapshot before Stage 2.
2. **Pooler used for `DIRECT_URL`** — migrations worked today; consider documenting direct host for future migrate troubleshooting.
3. **Geocoding vs address PIN** — live quotes used 110011 → 201304; document for UAT vs marketing copy.
4. **Large accounting migration** applied in the same deploy batch as observability (was already pending).
5. **Stage 1 runner** added at `scripts/shiprocket-live-stage1-preflight.ts` (not yet wired in `package.json`).

### Outstanding issues

- None blocking read-only provider verification for this run.
- Stage 2 still requires explicit approval, `SHIPROCKET_BOOKING_ENABLED` + pickup location + lifecycle guards, and backup confirmation.

---

## Final verdict

### **READY FOR STAGE 2** (read-only / migration criteria)

Stage 1 objectives are met: migrations applied, live auth and wallet OK, serviceability and real quote parsed, orchestration selection exercised, five audited HTTP exchanges in Postgres, wallet delta zero, booking disabled throughout.

**Mandatory stop:** No Stage 2 booking, AWB, or lifecycle runner without separate explicit approval.
