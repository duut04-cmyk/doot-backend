# Phase 27 — Release Blocker Remediation and Production Readiness Report

**Date:** 2026-12-30
**Project:** `/home/codedrill/dutt`
**Scope:** Re-audit Phase 26 findings, implement safe crash recovery for direct confirmation delivery, harden readiness disclosure, verify multi-instance rate-limit behavior, rehearse local backup/restore, refresh production operations documentation, and revalidate all three repositories.
**Boundary:** No deployment, commit, push, production infrastructure/secret/DNS change, production database access, real email/SMS/payment, real waitlist registration, campaign launch, migration rewrite, database reset, or user-work discard occurred.

## 1. Executive Summary

Phase 27 resolved the critical confirmation-email crash-recovery gap and two other important findings while preserving the Phase 24/25 direct-delivery architecture and all existing user work:

- **Crash recovery implemented (P1 resolved):** new authenticated Admin recovery endpoint/UI safely handles crashed/stale confirmation states without a background worker. It distinguishes definitely-pre-submission claims (safe single retry) from potentially-submitted attempts (marks `FAILED` with `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS` for manual reconciliation, never auto-resends), uses row locks + atomic claims to prevent concurrent duplicate recovery, preserves provider IDs/audit history, and blocks unsafe legacy/window-expired rows for owner review. All seven crash windows were analyzed and covered by unit tests with mocked providers plus real PostgreSQL concurrency integration tests.
- **Public `/ready` security correction (P1 resolved):** unauthenticated `/ready` now returns only `{status, checkedAt}` (with a 10-second cache) and never exposes database schema/worker/queue/provider internals or error details. Full diagnostics remain available only through the authenticated Admin readiness endpoint. Tests cover ready/not-ready/throw paths and minimum disclosure.
- **Rate-limiting multi-instance assessment:** Redis Lua `INCR`/`PEXPIRE` atomicity and fallback behavior were verified; a new test proves two Redis-backed store instances share counters atomically. Production still requires Redis/edge topology and `TRUST_PROXY_HOPS` to be provisioned and verified by owner.
- **Database backup/restore rehearsal:** fresh backup of the permitted local disposable database was restored into a fresh isolated PostgreSQL 16 container and verified (38 migrations, 73 tables, 293 indexes, 100 FKs, 2 SENT waitlist rows, runtime setting, audits, campaign preserved). Production backup/PITR remains owner-dependent.
- **Dependency audit remains clean:** backend (all + `--omit=dev`), Customer Platform, and Admin Panel all report **0 vulnerabilities**; lockfiles consistent (`npm ci --dry-run` pass). Phase 26 overrides remain in place; no new package upgrades were needed.
- **Hydration and stale copy remain fixed** from Phase 26; current regression confirms `127.0.0.1` dev/production hydration and updated direct-delivery copy.
- **Documentation/runbooks created/updated:** production deployment, env/secret manager, backup/restore, email failure/recovery, monitoring/alerting, incident response, rollback, migration strategy, and release approval runbook; CI doc rewritten; stale historical runbook marked superseded; release candidate manifest created.
- All local tests, typechecks, lints, builds, Prisma validation, fresh disposable migration replay, and audits passed.

**However, the release remains blocked.** No clean committed release candidate/SHAs exist, no remote CI has run on immutable SHAs, and production infrastructure prerequisites (hosting/domains/TLS/DNS, production secrets, Resend verified sender domain/DNS evidence, monitoring/alerting/on-call, production backup/PITR/restore evidence, production DB preflight/migration window, staging validation, and deployment/rollback rehearsal) are still unverified or absent. These are owner/infrastructure-dependent P0/P1 gates.

## 2. Final Verdict

**NOT PRODUCTION READY — RELEASE BLOCKED**

## 3. Phase 26 Findings and Updated Status

| Phase 26 ID | Finding                                                                       | Updated status                            | Phase 27 evidence / remaining work                                                                                                                                                                                                                                                                                                                                            |
| ----------- | ----------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-1        | No committed reproducible release candidate/SHAs; remote CI unverified        | **PARTIALLY_RESOLVED / BLOCKED_BY_OWNER** | Release candidate manifest created (`backend/docs/phase27-release-candidate-manifest.md`); workflows validated locally; heads unchanged, working trees still dirty/uncommitted; no commits/push authorized; remote CI absent.                                                                                                                                                 |
| P0-2        | Monitoring/alerting/on-call absent                                            | **BLOCKED_BY_OWNER**                      | Monitoring/alerting requirements table + alert thresholds/destinations/owners/evidence requirements documented in Phase 27 operations runbook; no external accounts/alert routes created or verified.                                                                                                                                                                         |
| P0-3        | Production backup/PITR/restore and DB preflight unverified                    | **PARTIALLY_RESOLVED / BLOCKED_BY_OWNER** | Local disposable backup/restore rehearsal passed (Section 8); production backup/PITR/RPO/RTO/preflight/restore evidence remains owner/DB-provider action.                                                                                                                                                                                                                     |
| P0-4        | Production env/hosting/DNS/TLS/Resend domain/secrets not provisioned/verified | **BLOCKED_BY_OWNER**                      | Env/secret/infrastructure checklists and source validation verified; production values/domains/DNS/TLS/Resend domain remain unavailable and unchanged.                                                                                                                                                                                                                        |
| P0-5        | Deployment/rollback/artifact process not ready                                | **PARTIALLY_RESOLVED / BLOCKED_BY_OWNER** | Phase 27 runbooks updated for Phase 24 architecture; old Phase 18I runbook marked superseded; no release SHAs/artifacts, deployment pipeline, staging rehearsal, or rollback drill available.                                                                                                                                                                                 |
| P1-1        | Stuck `SENDING` confirmation crash-recovery gap                               | **RESOLVED**                              | Implemented Admin recovery workflow (backend + BFF + UI), new ambiguous state `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS`, stale pre-submission safe reset, post-submission ambiguous marking, concurrent recovery protection, row lock/atomic claim, tests including concurrent PostgreSQL recovery. Existing retry/reconciliation/delete guards preserved; no worker introduced. |
| P1-2        | Redis/multi-instance rate-limit topology unverified                           | **PARTIALLY_RESOLVED / BLOCKED_BY_OWNER** | Verified atomic Redis script + shared-counter multi-instance unit test; fallback behavior tested; production Redis/multi-instance topology, WAF, and `TRUST_PROXY_HOPS` still need provisioning/verification.                                                                                                                                                                 |
| P1-3        | Cashfree/SMS production scope undecided                                       | **BLOCKED_BY_OWNER**                      | Classified `OWNER_DECISION_REQUIRED`/`REQUIRED_FOR_LAUNCH if full platform scope`; current production validation still requires Cashfree production + non-mock SMS; no scope change made.                                                                                                                                                                                     |
| P1-4        | Public `/ready` exposes internals / DB-heavy                                  | **RESOLVED**                              | Public `/ready` returns only `{status, checkedAt}` with 10s cache; failures throw minimal 503 without internal error; tests verify no worker/queue/schema/provider/error disclosure; authenticated Admin endpoint retains full diagnostics.                                                                                                                                   |
| P1-5        | CSP `'unsafe-inline'`/broad img-src and Customer sessionStorage refresh token | **OPEN / BLOCKED_BY_OWNER**               | Not changed; documented security acceptance/hardening decisions required.                                                                                                                                                                                                                                                                                                     |
| P1-6        | Resend production domain auth/delivery observability unverified               | **PARTIALLY_RESOLVED / BLOCKED_BY_OWNER** | SDK capabilities (`emails.send` idempotencyKey, `emails.get(id)`, `emails.list) inspected; recovery/manual reconciliation runbook documented; production domain/SPF/DKIM/DMARC/key permission/webhook/dashboard evidence still not available; no real send.                                                                                                                   |
| P1-7        | Launch/product/privacy decisions unresolved                                   | **OPEN / BLOCKED_BY_OWNER**               | Owner decision checklist documented in Section 14; no product/legal decisions made; timeout alignment (30s/30s), duplicate disclosure, client-clock visibility, static-policy fallback remain.                                                                                                                                                                                |
| P1-8        | Client timeout alignment (30s vs 30s+DB overhead)                             | **OPEN**                                  | No code change made; documented as owner/product decision; duplicate protection prevents duplicate sends.                                                                                                                                                                                                                                                                     |
| P2-1        | Two historic index-name drift differences                                     | **OPEN**                                  | Fresh replay checksums clean; `prisma migrate diff` still reports the two historic truncation-name diffs; no applied migration edited; owner/DB decision required.                                                                                                                                                                                                            |
| P2-2        | CI coverage/artifact gaps                                                     | **PARTIALLY_RESOLVED**                    | Customer CI now uses production-like HTTPS API placeholder (no localhost build); Admin CI explicit suite includes new recovery tests. Backend CI still excludes other non-waitlist DB suites; actions not SHA-pinned; no deployment workflow; remote CI unrun.                                                                                                                |
| P2-3        | Build cache/artifact hygiene                                                  | **PARTIALLY_RESOLVED**                    | Runbook documents excluding `.next/cache`, env files, logs/artifacts; no automated packaging exclusion implemented/tested.                                                                                                                                                                                                                                                    |
| P2-4        | Admin attempts `/ 5 maximum` copy                                             | **OPEN (P3)**                             | Not changed; existing tests still assert copy.                                                                                                                                                                                                                                                                                                                                |
| P2-5        | Admin CSP/access restriction/production admin provisioning                    | **OPEN / BLOCKED_BY_OWNER**               | Not changed; owner/security/ops action required.                                                                                                                                                                                                                                                                                                                              |
| P2-6        | Customer exhaustive responsive/browser matrix                                 | **OPEN**                                  | Hydration/build/tests pass; no new full device matrix run; staging validation remains.                                                                                                                                                                                                                                                                                        |
| P3-1        | Documentation/runbook cleanup                                                 | **RESOLVED**                              | `backend/docs/ci.md` rewritten; old Phase 18I runbook marked superseded; `docs/16-deployment-and-infrastructure.md` and `backend/README.md` updated; Phase 27 runbook created with all required checklists/procedures.                                                                                                                                                        |

## 4. Release Candidate Manifest (Exact SHAs)

Full manifest: `backend/docs/phase27-release-candidate-manifest.md`.

| Repository          | Branch                                | HEAD SHA (unchanged)                       | State                                                         |
| ------------------- | ------------------------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| `backend`           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | DIRTY/uncommitted (346 status entries; 242 untracked `-uall`) |
| `customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | DIRTY/uncommitted (121 status entries; 67 untracked)          |
| `admin-panel`       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | DIRTY/uncommitted (98 status entries; 150 untracked `-uall`)  |

- **Clean reproducible release candidate:** **DOES NOT EXIST.** HEAD commits predate the waitlist release work; working-tree/index states are dirty and inconsistent (staged deletions/migration-index divergence and untracked workflows/source); no commits, branches, tags, push, or deployments were created. The manifest lists required uncommitted changes, env variable names, all 38 migration SHA-256 checksums, build/test status, CI workflows/requirements, and owner decisions.
- Worktree snapshot is locally buildable/testable on Node 22.23.5 with the committed-lockfile-equivalent dependencies and specified env names; it cannot be reproduced from Git until owner-approved release commits are created.
- No remote CI evidence exists (`gh` not installed; push not authorized).

## 5. Files Changed by Repository (Phase 27)

_(Phase 26 remediation files remain uncommitted in the working tree and are listed in the manifest; Phase 27 changes below are cumulative uncommitted candidate changes.)_

### Backend

- `src/modules/waitlist/waitlist.confirmation-email.failures.ts` — added `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS`, ambiguity classification/message/list membership.
- `src/modules/waitlist/waitlist.confirmation-email.policy.ts` — added stale recovery window constant (`5 min`) and legacy classification inclusion.
- `src/modules/waitlist/waitlist.admin.repository.ts` — added transactional row-locked `recoverConfirmationEmail` with safe pre-submission reset, interrupted-post-submission ambiguous marking, legacy/window-expired action-required marking, and recovery result types; detail select includes `updatedAt`.
- `src/modules/waitlist/waitlist.admin.service.ts` — recovery orchestration/delivery/refresh/logging, new detail fields `confirmationEmailCanRecover`/`confirmationEmailRecoveryBlockedReason`, recovery response/result handling.
- `src/modules/waitlist/waitlist.admin.controller.ts` / `waitlist.admin.routes.ts` — `POST /api/v1/admin/waitlist/:id/recover-confirmation-email` authenticated ADMIN route.
- `src/core/errors/error-codes.ts` — recovery-not-available/in-progress codes.
- `src/modules/waitlist/waitlist.readiness.ts` — `getPublicReadiness` minimal summary + 10s cache; full `getSnapshot` retained for Admin.
- `src/app.ts` — public `/ready` returns only status/checkedAt and fails closed without internals/errors.
- Tests: `tests/waitlist.crash-recovery.test.ts` (new, 11 tests), `tests/readyEndpoint.test.ts` (new, 4 tests), `tests/waitlist.phase24.postgres.integration.test.ts` (+2 concurrent PostgreSQL recovery tests), `tests/waitlist.admin.http.test.ts` (+recovery route auth/404), `tests/rate-limit.redis-and-proxy.test.ts` (+multi-instance shared counter test), `tests/helpers/in-memory-waitlist-admin-repository.ts` (recovery support + updatedAt).
- Docs: `docs/phase27-production-operations-and-release-runbook.md` (new), `docs/phase27-release-candidate-manifest.md` (new), `docs/phase27-release-blocker-remediation-and-production-readiness-report.md` (this report), `docs/ci.md` (rewritten for current CI), `README.md` (production section updated).

### Customer Platform

- `.github/workflows/ci.yml` — CI build/type/test env switched from localhost API URL to production-like HTTPS placeholder `https://api.example.invalid/api/v1`; tests remain isolated via vitest config. (Phase 26 hydration/copy/config fixes remain in `next.config.ts`, `WaitlistNextSteps`, security headers test, test formatting.)

### Admin Panel

- `src/data/waitlistTypes.ts` — detail recovery fields + recovery result types.
- `src/lib/bff/waitlist.ts` — recovery backend path builder.
- `src/lib/bff/waitlistResponseValidation.ts` — detail recovery validation + recovery response validator.
- `src/lib/bff/waitlistHandlers.ts` — recovery BFF POST handler.
- `src/app/api/waitlist/[id]/recover-confirmation-email/route.ts` — new BFF route.
- `src/waitlist/api.ts` — `recoverWaitlistConfirmationEmail`.
- `src/waitlist/waitlistLoad.ts` — recovery response type guard/action helper.
- `src/waitlist/waitlistStatus.ts` — recovery notice builder.
- `src/waitlist/detail/index.tsx` — recovery action/modal integration/refresh/notice.
- `src/waitlist/components/WaitlistRegistrationDetailCard.tsx` — recovery button/copy when backend marks recoverable.
- `src/waitlist/components/RecoverConfirmationEmailModal.tsx` — new confirmation modal (explicit no-auto-resend/safe recovery copy).
- Tests: new `tests/waitlist.recovery.test.ts` (4 tests); updates to `waitlist.recovery`-related fixtures/BFF/routes/detail/reliability/delete/reconciliation/response-validation tests; `.github/workflows/ci.yml` explicit suite includes `tests/waitlist.recovery.test.ts`.

### Root docs

- `docs/phase18i-deployment-rollback-and-production-smoke-test-runbook.md` — added superseded warning pointing to Phase 27 runbook.
- `docs/16-deployment-and-infrastructure.md` — current architecture/runbook pointer.

### Outside repo

- Local disposable DB backup: `/tmp/opencode/phase27-local-db-backup-doot_pg_concurrency_test-20261230T070905Z.dump` (mode 0600; contains local test data; not shipped).
- Evidence logs `/tmp/opencode/phase27-*.log`; disposable replay/restore PostgreSQL containers created and removed.
- No env files changed; no migrations changed; no package changes in Phase 27 (Phase 26 dependency overrides remain).

## 6. Email Crash-Recovery Analysis and Implementation

### Architecture preserved

Direct delivery after registration commit; no confirmation worker, no campaign worker, no operational polling. Provider idempotency key `waitlist-confirmation-${registrationId}`; safe retry window 24h minus 1h margin; ambiguous outcomes never auto-retried. Atomic duplicate registration/email protection unchanged.

### Crash windows and handling

| #   | Crash window                                                                                      | Handling                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Registration commits, process crashes before sending (PENDING attempts=0, no submission identity) | Row remains visible in Admin as PENDING. After 5-minute stale window, authenticated Admin recovery (`POST /api/v1/admin/waitlist/:id/recover-confirmation-email` / Admin button) transitions to PENDING with `WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION`, then performs one direct delivery attempt using the normal claim/idempotency path. Recent rows return 409 `WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS`; concurrent recovery calls cannot both send (DB `FOR UPDATE` + updatedAt freshness + atomic claim; tested). |
| 2   | Provider request begins but network times out                                                     | Normal direct path catches `EmailDeliveryError` timeout as ambiguous: row becomes `FAILED` with `EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS`; API returns `RECONCILIATION_REQUIRED`; no retry/resend. If process also dies before failure persistence, stale SENDING post-submission recovery marks `FAILED` `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS`.                                                                                                                                                                                                |
| 3   | Provider accepts, process crashes before recording provider message ID                            | Row is stale `SENDING` with `SUBMISSION_IN_PROGRESS` + firstSubmittedAt/fingerprint; recovery marks `FAILED` with new `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS` and clears claim; no resend. Admin reconciliation must obtain authoritative provider evidence; `CONFIRM_PROVIDER_ACCEPTED` requires provider message ID, `CONFIRM_NOT_ACCEPTED` confirms failure without provider ID, `KEEP_BLOCKED` preserves blocked state/audit.                                                                                                          |
| 4   | Provider response arrives but DB update fails                                                     | Direct service attempts fallback persistence `FAILED` with `EMAIL_DELIVERY_ACCEPTED_PERSISTENCE_FAILED`, preserving provider message ID and sentAt when available; returns `RECONCILIATION_REQUIRED`, never false success. If fallback DB update also fails, row remains stale SENDING; recovery marks it `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS` for reconciliation; no resend.                                                                                                                                                           |
| 5   | DB update succeeds but client never receives response                                             | Row is `SENT` with provider message ID/sentAt; recovery rejects as `ALREADY_SENT`; duplicate registration returns `ALREADY_REGISTERED`/`NOT_SENT` with no second send; SENT rows immutable.                                                                                                                                                                                                                                                                                                                                               |
| 6   | Two concurrent recovery/retry requests                                                            | `recoverConfirmationEmail` locks row with `SELECT ... FOR UPDATE`, transitions only once, updates freshness; second request sees fresh state and returns 409 `WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS` (for safe reset) or `WAITLIST_CONFIRMATION_EMAIL_RECOVERY_NOT_AVAILABLE` (for already-marked ambiguous). The safe reset's delivery uses atomic claim, so only one provider attempt occurs. Real PostgreSQL concurrency test passes. Existing admin retry also serializes FAILED rows with row lock and atomic claim.      |
| 7   | Admin retries while original outcome ambiguous                                                    | `FAILED` ambiguous (timeout/network/interrupted/accepted-persistence-failed/concurrent) is in retry-blocked codes and `confirmationEmailCanRetry=false`; retry returns 409 `WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_REQUIRED`. After reconciliation `CONFIRM_NOT_ACCEPTED` (`EMAIL_DELIVERY_NOT_ACCEPTED_CONFIRMED`), normal retry is allowed subject to safe window/legacy checks; `CONFIRM_PROVIDER_ACCEPTED` marks SENT and never resends.                                                                                          |

### Admin visibility and safety

- Detail DTO exposes `confirmationEmailCanRecover`/`confirmationEmailRecoveryBlockedReason` plus existing status/error/timestamp/attempts/provider ID fields; Admin detail shows **Recover confirmation email** only for backend-approved stale PENDING/SENDING rows, with explicit copy that post-submission/interrupted outcomes are marked for reconciliation and never auto-resent.
- Recovery result includes outcome (`DELIVERY_ATTEMPTED`, `AMBIGUOUS_MARKED`, `ACTION_REQUIRED_MARKED`), refreshed status/attempts/nextAttemptAt/errorCode, requeued count; Admin displays truthful notice and refreshes detail/reconciliation panel.
- Legacy PENDING with attempts>0 and no identity, partial submission identity, or expired safe retry window is not sent; recovery marks it `FAILED` with `LEGACY_REVIEW_REQUIRED` or `IDEMPOTENCY_WINDOW_EXPIRED` for owner review.
- Do not delete registration/reconciliation history; existing delete guards block SENDING/reconciliation/action-required rows.
- Structured logs record safe recovery outcome/action without secrets or full email; actor/registration IDs logged.

### Resend documented capabilities (verified from installed SDK types only; no live lookup)

- `resend@6.28.0` types expose `emails.send(..., { idempotencyKey })`, `emails.get(id)`, and `emails.list(options)` (pagination options). App currently uses send with stable per-registration idempotency key and never auto-retries ambiguous outcomes.
- No provider lookup API was called; a restricted/sending-only key may not list/read messages/domains. Operator must use approved Resend dashboard/API access and treat returned message ID/evidence as authoritative. No claim that list filtering by idempotency key exists. Manual recovery procedure is documented in the Phase 27 runbook.

### Tests added (mocked provider only)

- `tests/waitlist.crash-recovery.test.ts` — **11 tests passed** covering windows 1,2/3/4,5,6,7, legacy/window-expired, in-progress guard, provider ID preservation, reconciliation evidence requirements, duplicate/no-resend.
- `tests/waitlist.phase24.postgres.integration.test.ts` — **8 tests passed** (fresh disposable PG) including two real concurrent recovery tests (safe pre-submission recovery sends once; stale post-submission marks ambiguous once without sending).
- Admin `tests/waitlist.recovery.test.ts` — **4 tests passed** plus BFF/route/validator tests.

## 7. Monitoring and Alerting Readiness

- Detailed monitoring requirement matrix (signal, monitor, threshold, alert destination, owner, status, proof) is in `backend/docs/phase27-production-operations-and-release-runbook.md#6-monitoring-and-alerting-runbook`, covering all required items: Backend availability, API error rates, registration failures, confirmation-email failures, ambiguous delivery states, DB connectivity, DB capacity, auth/authz failures, Admin API failures, payment provider failures (if in scope), rate-limit events, unexpected restarts.
- Application support present: concise `/health`, minimal cached `/ready`, authenticated Admin diagnostics, structured safe logs (`waitlist_*`, `rate_limit_*`, error handler request IDs), Admin audit/reconciliation visibility.
- **Actual external monitoring/alerting is NOT configured or verified**; no accounts, dashboards, alert routes, or on-call roster exist in repositories. Status: **BLOCKED_BY_OWNER**; evidence required before release: tested alert rules, dashboards, destinations, on-call/incident ownership.

## 8. Backup/PITR and Restore Rehearsal Results

- Permitted local DB `doot_pg_concurrency_test` pre-rehearsal read-only check: 38 migrations; 2 waitlist rows (both SENT); runtime setting `WAITLIST_CONFIRMATION_EMAIL_ENABLED=1 v2`; 2 runtime-setting audits; 1 campaign.
- Fresh backup (not touching local DB data): `/tmp/opencode/phase27-local-db-backup-doot_pg_concurrency_test-20261230T070905Z.dump`, 312,434 bytes, mode 0600, SHA-256 `0835fac59d566c71b20cff42f6ae70c74f388c92792fe09663bb6dd4c807716a`, `pg_restore --list` 605 entries.
- Restore rehearsal into a **fresh isolated disposable Docker PostgreSQL 16 container/database** (never over existing DB): `pg_restore --no-owner --no-privileges --exit-on-error` rc 0. Verified restored DB: 38 migrations, 0 unfinished/rolled back; enum includes `WAITLIST_REGISTRATION_ENABLED`/`WAITLIST_CONFIRMATION_EMAIL_ENABLED`; 73 public tables; 293 indexes; 100 FKs; 2 waitlist rows both SENT; setting `WAITLIST_CONFIRMATION_EMAIL_ENABLED=1 v2`; 2 audits; 1 campaign. Container removed.
- Local DB after rehearsal remained unchanged (38 migrations, 2 registrations, setting v1? `v2` preserved). This verifies local backup/restore mechanics only.
- Production backup frequency/retention/PITR/RPO/RTO/encryption/access controls/restore procedure and production DB preflight remain **BLOCKED_BY_OWNER / NOT VERIFIED**; checklist and restore runbook in Phase 27 operations runbook.

## 9. Infrastructure Readiness Checklist

Source-code requirements verified (to be satisfied by owner infrastructure evidence; no infra changed):

- **Backend hosting:** always-on Node 22.23.5 process (no waitlist worker needed); start `node dist/server.js`; graceful SIGTERM/SIGINT; `/health` liveness; minimal `/ready` readiness; use non-serverless long-lived process if relying on in-memory fallback; production build requires Prisma generate.
- **Customer Platform hosting:** Next.js 16.5.3 production build/start; build-time `NEXT_PUBLIC_API_BASE_URL=https://<API_HOST>/api/v1`; HTTPS/TLS/HSTS; static `/waitlist` + metadata; no `.env.local`/local secrets in artifact; exclude `.next/cache`.
- **Admin Panel hosting:** Next.js 16.5.3 production build/start; runtime server-only `BACKEND_API_URL=https://<API_HOST>` (no `/api/v1`); HTTPS for Secure cookies; recommend edge/SSO/IP restriction; exclude local QA/test credentials and env files.
- **Database hosting:** managed PostgreSQL 16 compatible; TLS required; network restricted to Backend egress/private VPC; separate migration role for `DIRECT_URL`; runtime pooled `DATABASE_URL` per provider; storage capacity/backups/PITR monitored; connection limits/transaction pooler compatibility verified.
- **DNS/domain ownership:** exact production customer, API, admin, database/provider, Resend sending subdomain records; owner controls registrar/DNS/Resend domain; TTL/certificate renewal plan; no DNS changes made here.
- **TLS certificates:** automatic renewal (provider/ACME/managed cert), HSTS, TLS 1.2+, redirect HTTP→HTTPS, no mixed content.
- **Reverse proxy/firewall/networking:** exact `TRUST_PROXY_HOPS` matching real proxy chain; inbound only HTTPS 443 to app/proxy, PostgreSQL not publicly exposed; outbound HTTPS allowlist to Resend/Cashfree/SMS/Shiprocket/Google/R2 as enabled; egress monitoring; no wildcard CORS origins; exact `FRONTEND_URL`/`ADMIN_FRONTEND_URL`; health-check routing and public `/ready` probe policy; `/api-docs` disabled in production.
- **Deployment/rollback strategy:** approved release SHAs/artifacts/checksums, staged/blue-green/canary or maintenance-window rollout, DB migration before app, traffic gate until smoke passes, known-good rollback target, owner approval gates; current status **NOT VERIFIED**.

All items above are configuration/source-verified requirements only; production infrastructure evidence is **BLOCKED_BY_OWNER** and not claimed.

## 10. Resend Production Readiness

- Source/integration verified: API key/sender config validation only checks presence/email syntax; Resend client uses hard timeout/AbortController; classifies permanent/retryable/ambiguous responses; normalizes/validates provider message ID; persists provider ID only on accepted SENT (or with accepted-persistence-failed reconciliation state); uses stable idempotency key; no automatic ambiguous resend. Webhook signature/timestamp verification code/tests exist; disabled by default (`WAITLIST_RESEND_WEBHOOK_ENABLED=false`); delivery state remains `UNKNOWN` unless webhook configured.
- Local Phase 25 evidence (historical, not repeated): two approved real sends accepted with provider IDs and user-confirmed delivery; no production send or inbox claim made in Phase 27.
- **Production requirements not independently verified (BLOCKED_BY_OWNER):** production sending domain, Resend domain verified status, SPF/return-path, DKIM selector/records, DMARC alignment, exact From identity (`EMAIL_FROM` precedence vs `RESEND_FROM_EMAIL`), production API-key scope/permissions/rotation, secret-manager storage, bounce/complaint handling, delivery monitoring, webhook secret/endpoint/events, operator dashboard/reconciliation access. Prior restricted-key domain API failure remains historical evidence, not proof. No DNS/Resend settings changed; no claim domain is verified.

## 11. Rate-Limiting and Multi-Instance Assessment

- In-memory store uses per-process Map; **not shared across instances** and only safe for single-instance/local fallback.
- Redis store uses a single Lua script (`INCR`, `PEXPIRE`, `PTTL`, max count) so counters/expiry are atomic across instances sharing Redis; on Redis error it logs and falls back to per-process memory (availability-preserving but degrades global consistency during Redis outage).
- Trusted proxy hop selection walks right-most X-Forwarded-For entries according to `TRUST_PROXY_HOPS`, preventing left-most spoof bypass; auth/waitlist rate limits use IP and normalized/hash keys; OTP limits include authenticated user/delivery scope.
- New Phase 27 test validates two Redis-backed store instances sharing counters (third request blocked across instances) and distinct client keys isolated. Existing tests cover atomic script args, Redis failure fallback, IP spoof resistance, waitlist/auth limits.
- **Admin API limits:** Admin BFF/Backend admin routes rely on authentication/ADMIN authorization and edge protections; there is no dedicated app-level admin mutation rate limiter (authentication login/refresh/OTP routes are limited). Owner should configure edge/WAF/IP rate limits for Admin APIs and verify.
- **Production configuration required:** configure `REDIS_URL` when running multiple Backend instances (or implement/verify equivalent shared edge limiter); verify Redis availability/failover, `TRUST_PROXY_HOPS`, trusted proxy chain, and monitor fallback events. Do not assume local memory limiting is multi-instance safe; no unverified Redis dependency was silently added.

## 12. Readiness Endpoint and Security Review

- **Fixed public `/ready`:** now returns only `{status, checkedAt}` (10s cached) and HTTP 200/503; no database schema flags, worker state, queue counts, provider/error details, or thrown error text. Full snapshot remains only on authenticated ADMIN `GET /api/v1/admin/waitlist/worker-readiness` (and Admin BFF protected by session/middleware).
- Tests verify ready/not-ready/throw and caching/minimal disclosure; Admin HTTP tests still verify full readiness behind ADMIN auth.
- **Reviewed controls:** authentication/session/refresh rotation/reuse revocation; ADMIN role guard; Admin HttpOnly/Secure/Lax cookies; same-origin CSRF mutation checks; CORS exact allowlists; input validation/Zod; Prisma parameterization; safe structured logging/redaction; production errors hide internal messages; Swagger disabled in production; no `x-powered-by`; Helmet headers; production source maps not enabled (`productionBrowserSourceMaps` absent; `.next/static` has 0 `.map` files for Customer/Admin local production builds); API public response fields constrained (no claim tokens/secrets; provider message ID only in authenticated Admin detail).
- **Remaining security items (not blocking code fixes here):** CSP `'unsafe-inline'` script/style and Customer broad `img-src https:`; Customer refresh token in `sessionStorage`; no WAF/bot challenge; security/product decisions in Section 14. No control was weakened.

## 13. Cashfree/SMS Scope

| Integration        | Classification                                                                                                             | Evidence / requirements                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cashfree payments  | **OWNER_DECISION_REQUIRED** (REQUIRED_FOR_LAUNCH if full platform transaction scope; DISABLED_FOR_LAUNCH if waitlist-only) | Current production env validation rejects `PAYMENT_GATEWAY=stub` and requires `PAYMENT_GATEWAY=cashfree`, `CASHFREE_ENABLED=true`, `CASHFREE_ENVIRONMENT=production`, production client credentials, and HTTPS return/notify URLs. No real payment initiated; no credentials changed. If waitlist-only launch is intended, owner must approve a scoped production-mode code/config change (not performed) rather than weakening security controls. |
| SMS (MSG91/Twilio) | **OWNER_DECISION_REQUIRED** (REQUIRED_FOR_LAUNCH if OTP delivery in launch scope; DISABLED_FOR_LAUNCH if waitlist-only)    | Production validation rejects `SMS_PROVIDER=mock`; requires msg91/twilio with credentials (msg91 also `MSG91_ENABLED=true` and template IDs). No real SMS sent. Safe disabled defaults remain in `.env.example` (mock false/development only); production cannot accidentally start with stub/mock because validation fails closed. Scope decision required.                                                                                       |

## 14. Privacy and Owner Decisions

No legal compliance is claimed. Owner decisions (create in owner register):

| ID     | Decision/question                                                            | Why it matters                                                               | Options                                                                   | Recommended                                                            | Consequences / approval                                                     |
| ------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| OD-P1  | Privacy policy and terms content/ownership                                   | Public waitlist collects name/email and sends communication                  | Publish policy/terms vs delay launch                                      | Publish approved policy/terms before public launch                     | Legal/owner approval required; missing policy is launch risk                |
| OD-P2  | Waitlist consent and confirmation-email communication consent wording        | Lawful basis/transparency for confirmation email                             | Explicit consent checkbox vs notice/legitimate-interest wording           | Clear notice + consent wording approved by counsel                     | Must align with actual direct-send behavior and privacy policy              |
| OD-P3  | Email communication consent/unsubscribe for future updates/campaigns         | Campaign/announcement compliance                                             | Consent/preference center/unsubscribe vs no campaigns                     | Keep campaigns disabled until unsubscribe/preference controls approved | Campaign start remains manual and requires separate approval                |
| OD-P4  | Data retention for waitlist/registration/delivery/audit data                 | Privacy minimization vs operational/audit needs                              | Define retention schedule vs indefinite                                   | Approved retention schedule with deletion/anonymization process        | Requires implementation/owner sign-off                                      |
| OD-P5  | Account deletion and waitlist deletion rights                                | User rights/erasure requests                                                 | Manual Admin deletion vs self-service workflow                            | Approved manual procedure + timeline before self-service               | Existing Admin delete guards protect in-flight/reconciliation/campaign rows |
| OD-P6  | Personal data export                                                         | Privacy rights/request handling                                              | Manual export vs self-service                                             | Manual approved request procedure initially                            | Operational process required                                                |
| OD-P7  | Admin access governance and production admin provisioning                    | Prevents unauthorized settings/data access                                   | Named admins + edge restriction/SSO vs open login                         | Least-privilege admins + edge/SSO restriction + audit review           | Owner/security approval; no production admin seeded by Phase 27             |
| OD-P8  | Audit log retention and review cadence                                       | Accountability/investigation                                                 | Retain per approved policy and periodic review                            | Minimum 1 year or legal requirement approved by counsel                | Owner/security/legal approval                                               |
| OD-P9  | Cookie/session behavior and Customer token storage                           | Refresh token currently in sessionStorage; Admin cookies HttpOnly/Secure/Lax | Accept risk vs migrate Customer to HttpOnly cookie / shorten tokens       | Plan migration to HttpOnly cookie; interim CSP/XSS hardening           | Security owner acceptance required if not remediated before launch          |
| OD-P10 | Public error messaging and duplicate-email disclosure                        | `ALREADY_REGISTERED` reveals existence; generic errors vs UX                 | Accept disclosure + WAF/anti-abuse vs anti-enumeration response           | Approve anti-enumeration/WAF or document accepted risk                 | Product/security decision                                                   |
| OD-P11 | Client clock visibility and static-policy fallback                           | Browser clock controls launch visibility; static policy cached until rebuild | Accept documented behavior vs server-time/update process                  | Approve documented behavior or schedule server-time fix                | Product/owner acceptance                                                    |
| OD-P12 | Production launch date/config (`WAITLIST_LAUNCH_ENABLED=true`, promo window) | Deployment gate and public policy                                            | Approve launch configuration vs continue staging                          | Only after all P0/P1 gates pass                                        | Explicit owner launch approval                                              |
| OD-P13 | Cashfree/SMS launch scope                                                    | Production startup requires real providers                                   | Full platform scope vs waitlist-only scoped change                        | Decide explicitly; do not weaken validation                            | Owner/business/security decision                                            |
| OD-P14 | Resend webhook/delivery tracking and operator dashboard access               | Delivery status currently UNKNOWN unless webhook enabled                     | Enable webhook/secret + monitor vs keep provider acceptance only          | Decide before launch; if enabled, configure/test webhook security      | Owner/email ops approval                                                    |
| OD-P15 | Incident/on-call/monitoring ownership and alert destinations                 | No external alerts currently configured                                      | Provide named owners/routes/thresholds vs accepted risk (not recommended) | Configure and test before launch                                       | Owner/ops approval                                                          |

## 15. CI and Migration Verification

- Workflows inspected/validated (YAML valid): Backend (migration manifest 38 + unit + pinned siblings + Postgres replay/integration + audit), Customer (Prettier list, lint, build, typecheck, full tests, explicit waitlist tests), Admin (Prettier, lint, build, typecheck/test typecheck, full tests, explicit waitlist tests including recovery).
- Migration manifest matches CI: 38 expected, 38 files, 0 missing/extra, 0 hash mismatch.
- Fresh disposable PostgreSQL replay: 38/38 applied, 38/38 checksums match files, 0 unfinished/rolled back; 73 tables; enum values verified; migration status clean; Phase 24/27 integration **8/8** passed. `prisma migrate diff` still reports two historic index-name truncation differences on `WaitlistConfirmationReconciliationEvent` (P2 open; no applied migration edited).
- CI gaps: no remote run evidence; workflow/source uncommitted; Backend CI DB job still only runs waitlist integration suite (other DB-gated suites not included); actions pinned by major tags not SHA; no deployment/approval pipeline. Customer CI now uses HTTPS production-like API placeholder for build; Admin explicit list includes recovery test.
- No remote CI success claimed; no push occurred.

## 16. Test/Build/Audit Results

All executed in Phase 27 after final source changes unless noted; no real email/SMS/payment/registration.

| Repository / check                                                           | Result                                                                                                                                                |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend full unit suite                                                      | **272 files passed / 7 skipped (279); 1860 tests passed / 34 skipped (1894)**                                                                         |
| Backend fresh disposable PostgreSQL migration replay                         | **38/38 applied; 38/38 checksums match; 0 failures**                                                                                                  |
| Backend Phase 24/27 PostgreSQL integration suite                             | **8/8 passed, 0 skipped**                                                                                                                             |
| Backend TypeScript (`tsc --noEmit`)                                          | Passed                                                                                                                                                |
| Backend ESLint                                                               | Passed (0 errors; 43 pre-existing warnings)                                                                                                           |
| Backend build (`prisma generate && tsc`)                                     | Passed                                                                                                                                                |
| Prisma validate                                                              | Passed                                                                                                                                                |
| Backend audit (all + `--omit=dev`)                                           | **0 vulnerabilities**                                                                                                                                 |
| Backend Prettier changed files                                               | Passed                                                                                                                                                |
| Customer Platform full suite                                                 | **59 files / 271 tests passed**                                                                                                                       |
| Customer explicit waitlist suite                                             | **10 files / 68 tests passed, 0 skipped**                                                                                                             |
| Customer typecheck / lint / production build / audit                         | Passed / **0 vulnerabilities**                                                                                                                        |
| Customer Prettier selected CI files                                          | Passed                                                                                                                                                |
| Customer hydration dev (localhost + 127.0.0.1) & production server 127.0.0.1 | Passed (hasOnSubmit true, HMR 101 dev, 0 console errors)                                                                                              |
| Admin Panel full suite                                                       | **59 files / 433 tests passed**                                                                                                                       |
| Admin explicit waitlist suite                                                | **15 files / 166 tests passed, 0 skipped**                                                                                                            |
| Admin typecheck + test typecheck / lint / build / audit                      | Passed / **0 vulnerabilities**                                                                                                                        |
| Admin Prettier CI scope                                                      | Passed                                                                                                                                                |
| Local backup/restore rehearsal                                               | Backup 312,434 bytes SHA-256 verified; restore rc 0; 38 migrations/73 tables/293 indexes/100 FKs/2 SENT rows/setting v2/2 audits/1 campaign preserved |
| `npm ci --dry-run` (Phase 26 check, unchanged lockfiles in Phase 27)         | Passed all three repos                                                                                                                                |

## 17. Remaining P0/P1/P2/P3 Blockers

### P0 — Release blockers

1. **P0-1 — No clean committed reproducible release candidate / immutable SHAs / remote CI:** working trees dirty/uncommitted; index/workflow/migration tracking inconsistencies; remote CI not executed on release SHAs. Release manifest exists, but commits/push require explicit owner approval.
2. **P0-2 — Production infrastructure/hosting/domains/TLS/DNS/secrets not provisioned/verified:** production domains, TLS renewal, reverse proxy/firewall, exact trusted proxy hops, database hosting/network/roles, secret-manager provisioning, production Resend domain/key verification all remain owner evidence gaps.
3. **P0-3 — Production backup/PITR/restore and DB migration preflight not verified:** local disposable restore rehearsal passed, but production backup/PITR/RPO/RTO/restore evidence, production read-only DB preflight, migration window/backup and rollback rehearsal remain required.
4. **P0-4 — External monitoring/alerting/on-call not configured/verified:** matrix/runbook exist; no external accounts, alert rules, dashboards, destinations, or named on-call proven.
5. **P0-5 — Deployment/rollback/artifact process not rehearsed:** no release artifacts/checksums/known-good rollback target or staging deployment/rollback drill.

### P1 — High-priority blockers / owner decisions

1. **P1-1 — Production rate-limit topology/Redis/WAF/Admin API limits:** Redis atomic multi-instance behavior verified in code/tests; production Redis/edge/WAF, trusted proxy config, and dedicated Admin mutation rate limiting/topology must be provisioned/verified.
2. **P1-2 — Cashfree/SMS launch scope undecided:** `NODE_ENV=production` validation requires production Cashfree + non-mock SMS; full-platform vs waitlist-only scope decision needed (no production providers activated).
3. **P1-3 — Production Resend domain/delivery observability:** verified sender domain/SPF/DKIM/DMARC/key permissions/webhook decision/operator dashboard/reconciliation access not independently verified; local Phase 25 evidence is not production proof.
4. **P1-4 — Security hardening/acceptance residuals:** CSP `'unsafe-inline'`/broad `img-src`, Customer sessionStorage refresh token, Admin edge access restriction, timeout alignment 30s/30s, XSS/WAF hardening require owner acceptance or remediation.
5. **P1-5 — Product/privacy decisions:** privacy policy/terms, waitlist/email consent, retention/deletion/export, audit retention, duplicate disclosure, client-clock visibility, static-policy fallback, production admin provisioning require owner/legal decisions.

### P2 — Important but manageable

- Historical index-name drift (2 items) decision/forward migration or acceptance.
- CI expansion (other DB-gated suites), action SHA pinning, deployment workflow/approval gates, artifact SBOM/checksums.
- Build cache/artifact hygiene automation (exclude `.next/cache`, envs, logs, reports).
- Admin attempts `/ 5 maximum` P3 copy update; exhaustive responsive/device matrix validation.
- Staging environment validation with production-like topology and provider mocks/sandbox.

### P3 — Improvements

- Admin attempts copy; GitHub Actions pinning; log retention/metrics tuning; documentation cleanup beyond Phase 27 runbook; formal privacy/retention policy implementation; optional admin audit for recovery/retry operations beyond logs/reconciliation table.

### Resolved items this phase

- P1 crash-recovery gap (`SENDING`/PENDING stale recovery, ambiguous marking, concurrent protection, Admin visibility/UI, reconciliation flow, tests).
- P1 public `/ready` info disclosure/heavy queries (minimal cached public summary; full Admin diagnostics retained).
- P3 documentation/runbook cleanup.
- Customer CI HTTPS build-env fidelity and Admin explicit recovery test coverage.
- Dependency audit remains 0 across repositories.

## 18. Exact Owner Actions Required

1. Approve release commits/tags/branches and push for all three repositories; resolve index/workflow/migration tracking inconsistencies without discarding user changes; provision CI secrets/vars and run remote CI on exact SHAs.
2. Provide production hosting/provider/domains/TLS/DNS/network/firewall proof; verify exact CORS/API origins, `TRUST_PROXY_HOPS`, and database network/role/pooler configuration.
3. Populate secret manager with production values (DB/runtime/migration, JWT, encryption key, Resend, provider/payment/SMS/R2/Google as applicable); verify access/rotation ownership; never reuse local/test secrets.
4. Verify production Resend sender domain/SPF/DKIM/DMARC/key permissions/operator dashboard; decide webhook/delivery tracking activation and test it with approved staging.
5. Verify production backup/PITR/restore rehearsal, RPO/RTO, access controls; approve production DB read-only preflight, migration window, backup, rollback/forward-fix owner.
6. Configure/test external monitoring, alert destinations, dashboards, on-call/incident roles, log retention; verify all signals in Section 7 runbook.
7. Provide Redis/topology (or edge limiter) for multi-instance rate limiting and test failover/fallback; decide/configure Admin API edge rate limits/WAF/SSO/IP restriction.
8. Decide Cashfree/SMS launch scope; if waitlist-only, approve scoped production configuration change without weakening validation; if full platform, verify production credentials/webhooks/refund reconciliation in approved staging.
9. Approve or remediate remaining security/product/privacy decisions in Section 14; publish privacy/terms/consent/retention/deletion/export procedures.
10. Approve staging environment validation and deployment/rollback rehearsal; explicitly approve production deployment, `WAITLIST_LAUNCH_ENABLED=true`, public traffic opening, and any future real email/campaign sends separately (Phase 25 two-send authorization does not cover Phase 27 or production).

## 19. Safe Next Steps

1. Owner reviews this report/manifest and approves release commits/branches/tags/CI setup.
2. Commit the preserved working-tree candidate through the approved manifest procedure; run all three workflows remotely on immutable SHAs until green.
3. Provision/verify production infra/domains/TLS/DNS/secrets/Resend/Redis; execute production DB preflight and backup/PITR verification.
4. Configure and test monitoring/alerting/on-call and rehearse rollback/restore in isolated staging.
5. Complete Section 14 owner/privacy decisions and Section 13 provider scope; remediate or explicitly accept remaining P1/P2 risks.
6. Run production-like staging validation (mocked/fake provider first) including Admin recovery/reconciliation, public readiness, admin settings persistence, CORS/CSP/TLS, multi-instance rate limiting, and failure drills.
7. Only after all gates and explicit separate owner approval, execute controlled production deployment/smoke with traffic gated, then enable public launch; do not send real emails/SMS/initiate payments/campaigns outside explicit approved scope.

## 20. Confirmation of All Safety Restrictions

- No deployment, production infrastructure modification, production DNS/domain setting change, or production environment/secret modification occurred.
- No production database was accessed or modified; all database work used the permitted local disposable DB read-only backup or fresh isolated disposable PostgreSQL containers (removed after tests).
- No real email, SMS, or payment was sent/initiated; no real waitlist registration was performed; no campaign was started.
- No commits, branches, pushes, or pull requests were made.
- No authentication, authorization, validation, rate-limit, or security controls were weakened; `/ready` disclosure was restricted, production URL validation added, and recovery safety added.
- No user changes were discarded/reset; existing working trees and env files were preserved (env hashes unchanged; local DB preserved with 2 SENT registrations, runtime setting v2, 1 campaign, 38 migrations).
- All completed test/build/audit commands and results are recorded above; unresolved findings remain visible in Sections 3 and 17.
