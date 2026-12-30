# Phase 25 — Controlled Local End-to-End Verification Report

**Date:** 2026-12-30
**Scope:** Local-only verification of the Phase 24 waitlist architecture across Customer Platform, Backend, local PostgreSQL, Resend, and Admin Panel.
**Final verdict:** **PASS — APPROVED REAL-SEND E2E VERIFIED THROUGH RESEND API ACCEPTANCE, WITHIN THE TWO-SEND LIMIT.** Both approved real confirmation emails were accepted by Resend with persisted provider message IDs. Confirmed inbox delivery is still pending the user's manual inbox check and is not claimed here.

---

## 1. Final Verdict

| Area                                                                       | Verdict                                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Phase 24 architecture present / retired workers absent                     | **Verified**                                                                             |
| Local disposable database identified, backed up, migration applied         | **Verified**                                                                             |
| Local services availability, CORS, Admin auth, readiness                   | **Verified**                                                                             |
| Backend/Customer/Admin tests, typecheck, lint, builds, Prisma validate     | **Verified**                                                                             |
| Local PostgreSQL migration integration test                                | **Verified (6/6 tests)**                                                                 |
| Mocked failure handling and campaign tests                                 | **Verified (105 tests, mocked only)**                                                    |
| Test 1: real primary registration -> DB commit -> Resend API acceptance    | **Passed — 1 authorized send used**                                                      |
| Test 2: duplicate primary registration -> no second email                  | **Passed**                                                                               |
| Test 3a: Admin Panel disable confirmation emails + persisted after refresh | **Passed**                                                                               |
| Test 3b: Admin Panel re-enable confirmation emails + persisted             | **Passed**                                                                               |
| Test 3c: second approved alias -> Resend API acceptance                    | **Passed — 2nd authorized send used**                                                    |
| Total real sends                                                           | **Exactly 2 of 2 authorized (limit respected; no retries/manual resend/campaign sends)** |
| Confirmed inbox delivery                                                   | **Pending user's manual inbox verification — NOT CLAIMED**                               |

---

## 2. Environment Verification

- Inspected `backend/docs/phase24-waitlist-architecture-simplification-report.md` and the current working tree.
- Confirmed retired worker files are absent:
  - `waitlist.confirmation-email.worker.ts`
  - `waitlist.campaign.worker.ts`
  - `waitlist.worker-bootstrap.ts`
  - `waitlist.maintenance-scope.ts`
  - `operational-polling.service.ts`
  - `operational-polling.lock.ts`
  - `operational-polling.repository.ts`
- `backend/src/server.ts` starts the HTTP server plus the unrelated payment-domain `refundReconciliationScheduler`; it does not start confirmation, campaign, or operational-polling background workers. `configureOperationalRefresh()` only wires manual refresh handlers. Source scan found only the refund scheduler `setInterval`.
- No obsolete retired worker/rollout/operational-polling env keys remain referenced in active Backend source/tests, `.env.example`, Backend CI, Admin source, or Customer source.
- Local env inspection (without printing secrets in this report):
  - `backend/.env` unchanged during Phase 25; SHA-256 `8ab46b819879c12d8f9f660d2c07dbf360aeb5b784e1e31d570299c9dd09419e`.
  - `DATABASE_URL` / `DIRECT_URL`: local `127.0.0.1:5432`, database `doot_pg_concurrency_test`.
  - `RESEND_API_KEY`: present in valid non-placeholder format (redacted).
  - `RESEND_FROM_EMAIL`: configured (redacted in this report).
  - `FRONTEND_URL`: `http://localhost:3000`; `ADMIN_FRONTEND_URL`: `http://localhost:3001`.
  - `WAITLIST_LAUNCH_ENABLED=true` was already set in local `backend/.env`; not changed. No production env inspected or modified.
  - Admin Panel `.env.local` has `BACKEND_API_URL=http://localhost:5001` and local admin credentials set; Customer Platform `.env.local` has `NEXT_PUBLIC_API_BASE_URL=http://localhost:5001/api/v1`.
- No env files or secrets were modified or exposed in this report.

---

## 3. Database and Migration Status

- Disposable local database: `doot_pg_concurrency_test` on local PostgreSQL 16 (`127.0.0.1:5432`; observed server address `127.0.0.1/32`; local PostgreSQL process).
- Pre-migration state: 37 migrations, new migration not applied, enum values only the existing three, 0 `PlatformRuntimeSetting` rows, 0 `WaitlistRegistration` rows.
- Backup created before migration:
  - `/tmp/opencode/phase25-db-backup-doot_pg_concurrency_test-20261230T061242Z.dump`
  - Mode 0600; 310,810 bytes
  - SHA-256: `d9dd9978b4bf427a1b0ce44d7e9c52e47781a54888396e65de472aa373b0c022`
  - `pg_restore --list` succeeded (605 entries).
- Migration applied with `npx prisma migrate deploy` (exit 0):
  - `20261230120000_add_waitlist_runtime_setting_keys` applied; `finished=true`, `rolled_back=false`, checksum `862f48a58506aa64407acd0f6a27578f8dec75ece46289c5a59a2c9ff28d556a`.
  - `_prisma_migrations` count now **38**.
  - `PlatformRuntimeSettingKey` includes `WAITLIST_REGISTRATION_ENABLED` and `WAITLIST_CONFIRMATION_EMAIL_ENABLED`.
- Post-live-test database state (verified read-only after both real sends):
  - **2** `WaitlistRegistration` rows total; both `status=REGISTERED`, `eligibilityStatus=ELIGIBLE`, `confirmationEmailStatus=SENT`, `confirmationEmailAttempts=1`, `confirmationEmailErrorCode=null`, claim token null, payload fingerprint present.
  - **2** distinct provider message IDs; `confirmationEmailSentAt` set for both.
  - `PlatformRuntimeSetting`: `WAITLIST_CONFIRMATION_EMAIL_ENABLED` `intValue=1`, `version=2` (enabled after the toggle test); `WAITLIST_REGISTRATION_ENABLED` absent/default-enabled.
  - **2** persisted `PLATFORM_RUNTIME_SETTING` admin audit entries (disable then enable).
  - Pre-existing local launch campaign row retained; no database reset, no deletion of existing records, no production/remote access.

---

## 4. Services Started / Verified

Services were already running locally and were verified rather than restarted.

| Service           | Verified state                                                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend           | Local `tsx watch src/server.ts`, cwd `/home/codedrill/dutt/backend`, listening `0.0.0.0:5001`; `/health` **200**, `/api/v1/health` **200**, `/api/v1/waitlist/policy` **200** |
| Customer Platform | Next.js dev server on `localhost:3000`; `/waitlist` **200**; actual browser form submissions succeeded                                                                        |
| Admin Panel       | Next.js dev server on `localhost:3001`; home **200**; actual browser Admin Panel authenticated session loaded controls, toggles saved and persisted after reload              |
| PostgreSQL        | Local PostgreSQL 16 at `127.0.0.1:5432`, database `doot_pg_concurrency_test`                                                                                                  |

Additional checks:

- **CORS:** preflight from `http://localhost:3000` to public waitlist and `http://localhost:3001` to admin settings returned **204** with matching allow-origin headers; `http://evil.example` preflight had no allow-origin header.
- **Admin authentication:** BFF login returned **200**; unauthenticated admin settings/readiness endpoints returned **401**. Admin Panel browser session displayed controls and authenticated admin list; settings GET returned defaults `registrationEnabled=true`, `confirmationEmailsEnabled=true`, versions 0, source `env` before tests.
- **Admin readiness:** status `ready`; database reachable/auth+waitlist schema ready; `directEmailDelivery={mode:"direct",provider:"resend"}`; campaign worker static `disabled`; queues empty; no blocking reasons.
- **Resend configuration:** configured in local Backend env; actual API acceptance verified in Tests 1 and 3 below.
- No background workers were started.

---

## 5. Actual Registration Test Results (Test 1 — Primary)

**Executed through the actual Customer Platform UI** at `http://localhost:3000/waitlist` (local browser, `localhost` origin), not a direct Backend call.

- Preconditions verified: local services healthy; waitlist registration enabled (`registrationEnabled=true`); confirmation emails enabled (`confirmationEmailsEnabled=true`); both setting sources `env`/defaults at version 0; no existing registration for the approved primary address.
- Approved primary recipient: `danielnaveen52+phase25-primary@gmail.com`.
- Customer Platform UI showed `REGISTRATION CONFIRMED` / “Your confirmation email ... has been accepted for sending.”
- Observed browser network request: `POST http://localhost:5001/api/v1/waitlist` -> **201**, duration ~730 ms; response body:
  `{"success":true,"data":{"status":"REGISTERED","confirmationEmail":"ACCEPTED"},"message":"You're on the waitlist. Your confirmation email has been accepted for sending."}`
- Database row (registration ID `2236470e-a289-427f-ba61-ecfa0466039a`):
  - `name`: `Daniel Phase25 Primary`
  - `status`: `REGISTERED`; `eligibilityStatus`: `ELIGIBLE`
  - `registeredAt`: `2026-12-30T06:24:00.945` (UTC observed)
  - `confirmationEmailStatus`: `SENT`
  - `confirmationEmailAttempts`: **1**
  - `confirmationEmailProviderMessageId`: **`01a2c59e-b1c5-7ac1-aa9f-1caf6224c100`**
  - `confirmationEmailSentAt`: `2026-12-30T06:24:01.621`
  - `confirmationEmailLastAttemptAt`: `2026-12-30T06:24:00.961`
  - `confirmationEmailFirstSubmittedAt`: `2026-12-30T06:24:00.981`
  - `confirmationEmailPayloadFingerprint`: present
  - `confirmationEmailErrorCode`: null; `confirmationEmailErrorMessage`: null; claim token null
- **Commit ordering:** the registration transaction committed (`registeredAt` and persisted row) before direct delivery claimed/prepared/sent; the `lastAttemptAt`/`firstSubmittedAt` timestamps are after `registeredAt`, and the provider acceptance timestamp is later still. No background worker was involved.
- **Send count:** exactly one successful registration POST and one direct-delivery attempt (`attempts=1`, one provider message ID), no retry/resend. This accounts for **real send 1 of 2**.

---

## 6. Actual Resend Delivery Result

| Send       | Recipient                                  | Provider acceptance                      | Provider message ID (persisted)        | Resend accepted at (sentAt) |
| ---------- | ------------------------------------------ | ---------------------------------------- | -------------------------------------- | --------------------------- |
| 1 (Test 1) | `danielnaveen52+phase25-primary@gmail.com` | **Accepted** (`ACCEPTED`, HTTP 201 flow) | `01a2c59e-b1c5-7ac1-aa9f-1caf6224c100` | `2026-12-30T06:24:01.621`   |
| 2 (Test 3) | `danielnaveen52+phase25-toggle@gmail.com`  | **Accepted** (`ACCEPTED`, HTTP 201 flow) | `01a2c5a0-21e5-7504-990e-b4744d218ee4` | `2026-12-30T06:25:35.842`   |

- Both are **Resend API acceptance + persisted provider message IDs**, not confirmed inbox delivery.
- **Confirmed inbox delivery:** **NOT YET VERIFIED** — user will manually check the parent inbox (`danielnaveen52@gmail.com`) and confirm. No inbox delivery is claimed in this report until the user confirms.

---

## 7. Duplicate Registration Result (Test 2)

- Submitted the same primary address `danielnaveen52+phase25-primary@gmail.com` again through the actual Customer Platform UI after Test 1.
- Observed browser network: `POST http://localhost:5001/api/v1/waitlist` -> **200**, response:
  `{"success":true,"data":{"status":"ALREADY_REGISTERED","confirmationEmail":"NOT_SENT"},"message":"This email is already registered for the waitlist. No new confirmation email was sent."}`
- UI displayed `ALREADY REGISTERED` / “This email is already on the waitlist — No new confirmation email was sent.”
- Database after duplicate: primary row count still **1**; same provider message ID `01a2c59e-b1c5-7ac1-aa9f-1caf6224c100`; `attempts` still **1**; `sentAt`, `lastAttemptAt`, `firstSubmittedAt` unchanged; error code still null; registration status unchanged. No extra row and no second email.
- No real Resend send was authorized or triggered by this duplicate test.

---

## 8. Admin Confirmation-Email Toggle Result (Test 3)

Performed through the actual authenticated Admin Panel UI in the local browser (`http://localhost:3001/waitlist`).

1. Initial UI showed `Confirmation emails` = **Enabled**, `Waitlist registration` = **Open**; Admin Panel statistics showed 1 sent, 0 pending, 0 failed.
2. Clicked **Disable confirmation emails**; Admin Panel showed “Waitlist operational settings saved.” and **Disabled**.
   - Browser network: `PATCH http://localhost:3001/api/waitlist/settings` -> **200**.
   - Database: `WAITLIST_CONFIRMATION_EMAIL_ENABLED` row created with `intValue=0`, `version=1`; 1 audit entry.
3. Reloaded/refreshed the Admin Panel page: it still rendered **Disabled** (`Enable confirmation emails` button), confirming persistence after refresh.
4. Per resumed instruction, no real registration was performed while confirmation emails were disabled.
5. Clicked **Enable confirmation emails**; Admin Panel showed saved and **Enabled**.
   - Browser network: `PATCH http://localhost:3001/api/waitlist/settings` -> **200**.
   - Database: same setting row now `intValue=1`, `version=2`; 2 audit entries total.
6. Registered the second approved alias `danielnaveen52+phase25-toggle@gmail.com` through the actual Customer Platform UI:
   - Browser network: `POST http://localhost:5001/api/v1/waitlist` -> **201**, ~1563 ms; response:
     `{"success":true,"data":{"status":"REGISTERED","confirmationEmail":"ACCEPTED"},"message":"You're on the waitlist. Your confirmation email has been accepted for sending."}`
   - UI displayed `REGISTRATION CONFIRMED` / confirmation email accepted for sending.
   - Database row: `name=Daniel Phase25 Toggle`, `registeredAt=2026-12-30T06:25:34.399`, `status=REGISTERED`, `eligibilityStatus=ELIGIBLE`, `confirmationEmailStatus=SENT`, `confirmationEmailAttempts=1`, `confirmationEmailProviderMessageId=01a2c5a0-21e5-7504-990e-b4744d218ee4`, `confirmationEmailSentAt=2026-12-30T06:25:35.842`, `confirmationEmailLastAttemptAt=2026-12-30T06:25:34.418`, `confirmationEmailFirstSubmittedAt=2026-12-30T06:25:34.436`, error code/message null, claim token null, payload fingerprint present.

- This was **real send 2 of 2**; exactly one successful registration POST and one direct delivery attempt for this alias, no retry/resend.
- Waitlist registration remained open/enabled throughout; only confirmation emails were toggled.

---

## 9. Waitlist Enable/Disable Result

**Not performed live in Phase 25.** Admin Panel showed waitlist registration **Open** and defaults enabled; the resumed authorized tests did not require toggling registration closed. This path remains covered by mocked and local PostgreSQL integration tests (closed registration returns `410 WAITLIST_REGISTRATION_CLOSED`, no row created, no sender called). No production launch env variable was changed.

---

## 10. Failure-Handling Test Results (Mocked Resend Only)

Executed mocked suite: **10 files passed, 105 tests passed** (`waitlist.direct-email`, `resend.client`, `waitlist.confirmation-email`, `waitlist.campaign.immediate`, `waitlist.campaign.email`, `waitlist.campaign.repository`, `waitlist.admin.http`, `waitlist.admin-retry-direct`, `waitlist.operational-settings`, `waitlist.operational-toggle-registration`). No real provider failure was induced.

Covered scenarios:

- **Provider rejection / permanent errors:** classified and persisted as failed; registration remains committed; no false success.
- **Network failure:** classified as ambiguous; not success/failure.
- **Timeout:** bounded abort/timeout and reconciliation-required handling; persisted ambiguous failure code; never success.
- **Invalid provider response / malformed ID / missing provider message ID:** rejected/treated as ambiguous; never reported as confirmed success.
- **Commit/ordering and persistence failures:** sender called only after registration commit; registration survives email failure; sender never called when registration creation fails; provider acceptance with SENT persistence failure does not falsely report success.
- **Duplicate/concurrency:** duplicate and concurrent duplicate paths create one row/send at most; duplicate path never invokes sender.
- **Admin retry:** admin-disabled failed email retry directly invokes delivery and refreshes state; ambiguous/non-failed cases blocked without delivery.
- **No worker:** direct-delivery tests and server lifecycle test confirm confirmation/campaign workers are not required or started.

---

## 11. Campaign Test Results (Mocked Provider Only)

- Mocked campaign tests passed in the 105-test targeted run (`waitlist.campaign.immediate`, `waitlist.campaign.email`, `waitlist.campaign.repository`).
- Local PostgreSQL integration test `tests/waitlist.phase24.postgres.integration.test.ts` was run before the live sends against the migrated local disposable DB: **1 file, 6 tests passed, 0 skipped**, covering concurrent pre-launch rejection, concurrent start with immediate exactly-once send per recipient, failed recipient persistence and admin retry without resending sent recipients, zero-recipient completion, admin settings persistence/version conflict/audit, and closed/email-disabled registration + Prisma admin retry reset.
- Admin auth/route validation passed in `tests/waitlist.admin.http.test.ts`.
- **No real campaign was started and no bulk emails were sent.** Existing local campaign row was preserved.

---

## 12. Regression Test Results

Executed before the two live sends; no source code changes occurred during Phase 25, and post-live tests were read-only to avoid mutating the persisted live verification data.

| Check                                                                           | Result                                                                        |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Backend full unit suite (`WAITLIST_LAUNCH_ENABLED=false`, DB/test URLs removed) | **270 files passed / 7 skipped (277); 1832 tests passed / 32 skipped (1864)** |
| Phase 24 local PostgreSQL integration test against migrated local DB            | **1 file / 6 tests passed, 0 skipped**                                        |
| Targeted mocked failure + campaign + admin tests                                | **10 files / 105 tests passed**                                               |
| Backend TypeScript (`tsc --noEmit`)                                             | **Passed**                                                                    |
| Backend lint                                                                    | **Passed** (0 errors; 43 pre-existing warnings)                               |
| Backend build                                                                   | **Passed**                                                                    |
| Prisma validate                                                                 | **Passed**                                                                    |
| Admin tests                                                                     | **58 files / 427 tests passed**                                               |
| Admin typecheck + test typecheck                                                | **Passed**                                                                    |
| Admin lint                                                                      | **Passed**                                                                    |
| Admin build                                                                     | **Passed**                                                                    |
| Customer tests                                                                  | **59 files / 270 tests passed**                                               |
| Customer typecheck                                                              | **Passed**                                                                    |
| Customer lint                                                                   | **Passed**                                                                    |
| Customer build                                                                  | **Passed**                                                                    |
| Service health after live tests                                                 | Backend `/health` 200; Customer `/waitlist` 200; Admin Panel 200              |

---

## 13. Exact Files Changed in Phase 25

Repository files:

- **Updated:** `backend/docs/phase25-controlled-local-end-to-end-verification-report.md` (this report).

Local database / outside-repo artifacts:

- Local disposable database `doot_pg_concurrency_test` migrated with `20261230120000_add_waitlist_runtime_setting_keys` (38th migration).
- Live verification data persisted in local disposable DB:
  - 2 `WaitlistRegistration` rows for the two approved aliases (both `SENT`, one attempt each, distinct provider message IDs).
  - `PlatformRuntimeSetting` row `WAITLIST_CONFIRMATION_EMAIL_ENABLED` (`intValue=1`, `version=2`) after disable->enable.
  - 2 `AdminAuditLog` entries for the runtime setting updates.
- Backup: `/tmp/opencode/phase25-db-backup-doot_pg_concurrency_test-20261230T061242Z.dump`.
- Evidence logs under `/tmp/opencode/phase25-*.log`.
- No source code changes were required in Phase 25.
- No `.env` / `.env.local` files modified; no production infrastructure or secrets modified.

---

## 14. Remaining Blockers / Notes

1. **Inbox delivery confirmation pending:** user will manually check `danielnaveen52@gmail.com` for the two accepted emails (primary and toggle aliases). Resend API acceptance + persisted provider message IDs are verified; inbox delivery is not yet confirmed and is not claimed.
2. **Send limit exhausted:** exactly **2 of 2** authorized real Resend sends were used. No further real send, resend, or retry is authorized/permitted without a new explicit approval.
3. **Waitlist closed-registration live E2E** was not performed in this resumed test sequence (not required by the updated authorized actions); covered by mocked/DB integration tests.
4. **Pre-existing Phase 23E hydration issue** (`127.0.0.1:3000/waitlist` vs `localhost:3000/waitlist`) remains outside Phase 25 scope; actual browser submissions used `localhost` where hydration worked.
5. **No production deployment/config/secrets changes**, no campaign launch, no bulk sends.
