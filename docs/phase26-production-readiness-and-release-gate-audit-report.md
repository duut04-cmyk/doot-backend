# Phase 26 — Production Readiness and Release Gate Audit Report

**Date:** 2026-12-30
**Project:** `/home/codedrill/dutt`
**Scope:** Evidence-based production-readiness audit across Backend, Customer Platform, Admin Panel, database/migrations, infrastructure configuration, security, CI/CD, Resend readiness, operational reliability, and regression verification.
**Boundary:** No deployment, push, commit, production env/secret change, production database access, real email send, campaign launch, registration deletion, database reset, migration rewrite, or user-change discard occurred. Local disposable test databases were used only for fresh migration replay; the existing local `doot_pg_concurrency_test` data (including the two Phase 25 registrations and persisted runtime setting) was preserved.

## 1. Executive Summary

Phase 24/25 functionality is intact and the local verification baseline is strong. Three safe source remediations were completed in Phase 26:

1. **Backend dependency audit cleared (4 HIGH + 3 MODERATE -> 0):** compatible transitive overrides for `deepmerge-ts`, `effect`, `glob`, and `minimatch` in `backend/package.json` / `package-lock.json`; Prisma stayed on the existing 6.19.3 major; Customer Platform and Admin Panel audits remain at 0.
2. **Phase 23E hydration P1 fixed:** Next.js 16 was blocking `127.0.0.1` dev HMR/resources because it was not in `allowedDevOrigins`. Added loopback dev origins in `customer-platform/next.config.ts`; verified `http://127.0.0.1:3000/waitlist` now hydrates, HMR WebSocket returns 101, and there are zero console errors. Production build + `next start` was also verified to hydrate at `127.0.0.1`.
3. **Stale public waitlist following copy and production origin validation fixed:** `WaitlistNextSteps` now describes immediate direct confirmation delivery instead of queued/background processing. Backend production env validation now rejects non-HTTPS/local/invalid production frontend, admin, and Cashfree URLs.

All executed local regression suites/builds/checks pass after the changes. However, **the release is still blocked**. The repositories have no committed waitlist release candidate, remote CI has not run on immutable SHAs, and production operational prerequisites (monitoring/alerting/on-call, verified backups/PITR/restore, production DB preflight/backup, verified production domains/TLS and Resend sender-domain authentication, production secret/provider topology, staging validation, and a current deployment runbook) are missing or unverified. The confirmation `SENDING` crash-recovery gap also remains open.

## 2. Final Release Verdict

**NOT PRODUCTION READY — RELEASE BLOCKED**

The application passes local tests, builds, audits, and fresh migration replay, and the verified Phase 24 direct-delivery architecture was preserved. Release is blocked by P0 release-baseline/operational gates and P1 production security/operational findings documented in Section 17. Passing tests and a clean dependency audit do not substitute for the missing release, CI, migration-preflight, and operational evidence.

## 3. Repository and Git Status

### Current state (verified, pre-existing user changes preserved)

| Repository          | Branch                                | HEAD                                       | Dirty status entries        |                                                                   Worktrees |
| ------------------- | ------------------------------------- | ------------------------------------------ | --------------------------- | --------------------------------------------------------------------------: |
| `backend`           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | 342 default / 239 untracked | main + `backend-waitlist-integration-2027` + `backend-waitlist-launch-2027` |
| `customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | 121 default / 67 untracked  |                             main + `customer-platform-waitlist-launch-2027` |
| `admin-panel`       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | 98 default / 147 untracked  |                                   main + `admin-panel-waitlist-launch-2027` |

- Remotes are configured (`origin` GitHub); no commit, branch creation, push, PR, or deploy was performed.
- All three working trees contain substantial inherited staged/unstaged/untracked changes from earlier phases. The HEAD/index baseline still lacks the waitlist release source and has staged index inconsistencies (e.g., migration/index divergence, workflow deletions/untracked replacements). These were preserved and are a release blocker, not something Phase 26 was authorized to fix by committing/pushing.
- Prior reports read and reconciled:
  - `docs/phase23e-local-waitlist-end-to-end-acceptance-and-release-readiness-report.md`
  - `backend/docs/phase23f1-backend-git-release-source-recovery-report.md`
  - `backend/docs/phase23f2-migration-and-ci-release-integrity-report.md`
  - `backend/docs/phase23f3a-owner-approval-release-manifest-and-remediation-plan.md`
  - `backend/docs/phase23f3b-approved-release-remediation-and-candidate-build-report.md`
  - `backend/docs/phase24-waitlist-architecture-simplification-report.md`
  - `backend/docs/phase25-controlled-local-end-to-end-verification-report.md`
- Baseline report created before changes: `backend/docs/phase26-release-readiness-baseline.md`.

### Unresolved Phase 23/24/25 items

- Phase 23E: `127.0.0.1` hydration/HMR P1 — **fixed in Phase 26**; stale `WaitlistNextSteps` copy P2 — **fixed in Phase 26**; `SENDING` crash recovery P1 — **still open**; timeout alignment, delivery webhook/observability, direct-delivery kill switch, Redis rate-limit topology, Admin attempts copy, client-clock/duplicate disclosure/static-policy decisions — remain open/accepted-risk decisions.
- Phase 23F1/F2/F3A/F3B: no committed reproducible release candidate/SHAs; CI/release workflow baseline unexecuted remotely; candidate allowlist/commit procedure not executed; migration diff drift; operational prerequisites.
- Phase 24: local migration applied only to disposable/local DB by Phase 25; production existing-DB migration not applied; retired workers/env cleanup verified.
- Phase 25: local disposable DB migrated to 38 migrations; two approved real Resend sends accepted with persisted message IDs and user confirmed delivery; duplicate and Admin email toggle verified; local service/data remains preserved.

## 4. Security Audit

### Verified controls (evidence)

- **Authentication:** JWT access tokens verified with signature/expiry; session `sid` checked against DB refresh session; user status (`ACTIVE`, `SUSPENDED`, `DELETED`) enforced; refresh tokens are opaque random values stored hashed, rotated transactionally with family/session reuse revocation; logout revokes family/session; bcrypt password hashing; generic credential/reset errors; admin login rejects non-ADMIN accounts. Evidence: `src/core/middleware/authenticate.ts`, `authorize.ts`, `src/modules/auth/auth.service.ts`, auth tests (full Backend suite green).
- **Authorization:** Admin waitlist router applies `authenticate` + `requireRole("ADMIN")` globally (`waitlist.admin.routes.ts`); DB-backed user role only; backend enforces even if Admin BFF is bypassed. Tests cover 401/403 and non-admin settings mutation rejection (`waitlist.admin.http.test.ts`).
- **Session/CSRF:** Admin cookies are `HttpOnly`, `Secure` in production, `SameSite=Lax`; Admin middleware enforces session presence and same-origin Origin/Referer validation for all `/api/*` mutations; BFF uses server-only `BACKEND_API_URL`, `cache: no-store`, bounded timeout. Public waitlist uses `credentials: "omit"` and no Authorization header. Evidence: `admin-panel/src/lib/auth/cookies.ts`, `csrf.ts`, `apiRequestPolicy.ts`, `middleware.ts`, tests.
- **CORS:** exact explicit origin allowlist, never reflective/wildcard; production with unset URLs denies cross-origin; local preflight verified allowed origins 204 and disallowed origin no ACAO; production env validation now rejects non-HTTPS/local origin values.
- **Rate limiting:** public waitlist 10/IP and normalized-email-hash 5/15 min; Redis Lua store with bounded fallback to memory if Redis unavailable; trusted-proxy hop selection prevents left-most X-Forwarded-For spoofing; Retry-After exposed. Tests pass (`rate-limit.redis-and-proxy.test.ts`, waitlist rate-limit tests).
- **Validation/injection:** Zod schemas trim/limit/normalize waitlist input; Prisma parameterized queries; 1 MB JSON limit; malformed JSON handled safely; Prisma unique constraints protect duplicates.
- **Secrets/logging:** Pino structured logging with allowlisted request/error serializers and destructive redaction paths; log tests cover no authorization/cookie/query/body/secret/PII leakage; production error handler hides unknown error messages; development raw error messages are dev-only. No tracked `.env`; `.gitignore` excludes env files; no committed Resend/API/private keys found in inspected source/examples/workflows.
- **Headers/production exposure:** Helmet; `x-powered-by` disabled; HSTS/Referrer-Policy/X-Frame-Options/X-Content-Type-Options via Helmet; Swagger always disabled by `resolveSwaggerExposure` in production; dev OTP/mock simulation flags rejected in production; `SMS_OTP_RECIPIENT_OVERRIDE` rejected in production.
- **Waitlist security:** atomic claim tokens, provider idempotency key, timeout/ambiguous classification, no auto-resend/auto-retry on ambiguity, admin retry only for FAILED safe rows, delete guards for in-flight/reconciliation/campaign-linked rows, webhook signature/timestamp verification tests pass (webhook runtime disabled by default).
- **Phase 26 hardening:** backend production env validation now requires production `FRONTEND_URL`/`ADMIN_FRONTEND_URL` (if set) to be exact HTTPS non-local origins and `CASHFREE_RETURN_URL`/`CASHFREE_NOTIFY_URL` (if set) to be HTTPS non-local URLs; tests added and passing.

### Open security findings

- **P1 — `SENDING` crash recovery gap:** if a process dies after claim/prepare or provider submission before terminal persistence, the row stays `SENDING`; Admin delete blocks it and reconciliation currently accepts only `FAILED` ambiguous rows. No safe operator recovery path is implemented; manual DB intervention would be required.
- **P1 — distributed rate limiting/topology:** Redis is optional; production without `REDIS_URL` logs an error and uses per-instance in-memory buckets. Production multi-instance topology, `TRUST_PROXY_HOPS`, and edge/WAF/bot protection must be configured and tested.
- **P1 — public `/ready` endpoint:** unauthenticated, returns schema/queue/worker metadata and performs many DB queries with no caching/rate limit. Restrict at proxy/edge or rate-limit/cache before public exposure (`/health` is the lighter liveness check).
- **P2 — CSP residuals:** Customer/Admin CSP retains `'unsafe-inline'` script/style allowances; Customer `img-src` allows broad `https:`. Exact API connect-src is pinned in production, but owner acceptance or future nonce/hash tightening is required.
- **P2 — Customer token storage:** Customer refresh token is persisted in `sessionStorage` (XSS-readable); Admin uses HttpOnly cookies. Accept as documented risk or migrate Customer auth to HttpOnly cookie/short-lived token hardening.
- **P2 — product/privacy decisions:** browser-clock launch visibility (`Date.now()`), duplicate email-existence disclosure (`ALREADY_REGISTERED`), and static-policy fallback acceptance remain owner decisions; no anti-enumeration/WAF/CAPTCHA layer exists in repo.
- **P2 — build artifact hygiene:** local Turbopack `.next/cache` contained local server env values (R2 keys) from the build host cache; deployed production artifacts must exclude `.env.local`, `.next/cache`, logs, reports, and test artifacts. Inspected shipped-style `.next/static` and `.next/server` did **not** contain server-only secret values; only the intentionally public `NEXT_PUBLIC_*` key and generic library/help strings were found.
- **P3 — Admin attempts copy:** detail still displays `attempts / 5 maximum` while direct delivery has no automatic 5-attempt retry limit; minor misleading copy.

## 5. Dependency Vulnerability Results

### Before vs after

| Repo                   | Before (`npm audit`) | After (`npm audit`) |
| ---------------------- | -------------------: | ------------------: |
| Backend (all deps)     |   4 HIGH, 3 MODERATE |               **0** |
| Backend (`--omit=dev`) |   4 HIGH, 3 MODERATE |               **0** |
| Customer Platform      |                    0 |               **0** |
| Admin Panel            |                    0 |               **0** |

### Findings and remediation

| Package          | Before | Advisory                                            | Dependency path                                       | Production exploitability                                                                       | Remediation                                                                              | Risk / verification                                                                                                                      |
| ---------------- | ------ | --------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `@prisma/config` | 6.19.3 | via `deepmerge-ts`/`effect` (HIGH)                  | `prisma` -> `@prisma/config` (CLI/config build chain) | CLI/config loading, not request-time runtime; present via optional peer chain in audit          | kept Prisma 6.19.3; override `deepmerge-ts` 7.1.5 -> 8.0.0 and `effect` 3.21.0 -> 3.22.1 | `deepmerge-ts` major override; verified `prisma generate`, `prisma validate`, `migrate status`, fresh `migrate deploy`, full tests/build |
| `deepmerge-ts`   | 7.1.5  | GHSA-ggr8-5vv4-36mx, HIGH                           | `@prisma/config`                                      | Dev/CLI config merge; recursive graph exhaustion potential in untrusted config inputs           | override to 8.0.0 (`deepmerge` export retained)                                          | API checked, Prisma CLI flows pass                                                                                                       |
| `effect`         | 3.21.0 | GHSA-7589-6fvf-x4pw, HIGH                           | `@prisma/config`                                      | Dev/CLI schema/config parsing; ReDoS potential                                                  | override to 3.22.1 (same major patch)                                                    | Prisma validate/generate/tests pass                                                                                                      |
| `glob`           | 11.1.0 | GHSA-3g3m-2fjr-6pw4, MODERATE                       | `swagger-jsdoc` -> `glob`                             | Swagger docs generation; Swagger disabled in production, but package is a production dependency | override to 15.0.20 (Node 22 compatible; `glob.sync` works)                              | `app.swagger.test.ts` 5/5, build/full suite pass; major override risk noted                                                              |
| `minimatch`      | 10.2.6 | GHSA-g3hv-75wg-m249 / GHSA-c859-jr93-m5j4, MODERATE | `glob` + eslint/tseslint chains                       | Swagger/CLI/lint globbing                                                                       | override to 11.0.31                                                                      | lint/full suite/Swagger pass; lock dedupes cleanly                                                                                       |
| `prisma`         | 6.19.3 | HIGH via `@prisma/config`                           | direct dev/CLI (optional peer chain)                  | CLI/config/build; runtime `@prisma/client` unaffected by override                               | kept 6.19.3 major; transitive overrides clear advisory                                   | avoids Prisma 7/8 breaking migration; all Prisma flows pass                                                                              |
| `swagger-jsdoc`  | 6.3.0  | MODERATE via `glob`/`minimatch`                     | direct production dependency                          | OpenAPI generation (disabled in production runtime)                                             | no major swagger-jsdoc upgrade; transitive overrides resolve advisories                  | Swagger route tests + build pass                                                                                                         |

- Updated `backend/package.json` with `overrides` and regenerated `backend/package-lock.json` (`npm install`); `npm ci --dry-run --ignore-scripts` succeeded for all three repositories.
- No `npm audit fix --force`, no blind major framework upgrades, no security control removal.
- No vulnerabilities remain reported by npm audit in any repository.

## 6. Hydration Issue Investigation and Resolution

### Root cause

Next.js 16.5.3 dev server blocks cross-origin dev resources via `blockCrossSiteDEV` (`node_modules/next/dist/server/lib/router-utils/block-cross-site-dev.js`). Its default origin allowlist includes `localhost`/`**.localhost` and the bound host, but not `127.0.0.1` for the local dev process. The dev log contained:

> Blocked cross-origin request to Next.js dev resource `/_next/hmr` from `"127.0.0.1"`… add it to `allowedDevOrigins`

Consequences reproduced before fix:

- `http://127.0.0.1:3000/waitlist`: SSR form rendered but `__reactProps` had **no onSubmit**; HMR WebSocket failed with `ERR_INVALID_HTTP_RESPONSE`; console repeatedly logged WebSocket errors; page did not hydrate. Native form had no method/action, creating the prior native GET query-leak risk if Enter was pressed.
- `http://localhost:3000/waitlist`: hydrated normally (`hasOnSubmit=true`), HMR 101, no errors.

### Fix

- `customer-platform/next.config.ts`: added `allowedDevOrigins: ["127.0.0.1", "[::1]"]` with comment that Next only consults this in development; no wildcard.
- Added regression assertion in `src/lib/security/security-headers.test.ts` checking loopback dev origins are configured without wildcard.

### Verification

- Dev after fix (Next dev auto-restarted on config change):
  - `http://127.0.0.1:3000/waitlist`: **hydrated** (`hasOnSubmit=true`), HMR WebSocket **101**, console errors **0**, new copy present, old queue copy absent.
  - `http://localhost:3000/waitlist`: **hydrated**, no console errors.
- Production build + `next start -p 3101`:
  - `http://127.0.0.1:3101/waitlist`: HTTP 200, hydrated (`hasOnSubmit=true`), console errors **0**, SSR page/SEO title rendered, new copy present.
- No hydration warnings were hidden/suppressed; the underlying dev-origin policy issue was fixed.
- No real registration or email was performed during Phase 26 verification.
- Note: the Next dev server process for Customer auto-restarted at `12:07` when the config changed and is running again; Admin/Backend dev servers remain running.

## 7. Backend Readiness

### Verified

- Health: `/health` 200, `/api/v1/health` 200; `/ready` 200 with DB/auth/waitlist schema ready, `directEmailDelivery={mode:"direct",provider:"resend"}`, campaign worker static `disabled`, queues empty, no blocking reasons. Local DB has 2 `SENT` registrations with distinct provider IDs and `providerAcceptedCount=2`.
- Waitlist architecture preserved: direct delivery after commit; transactional registration/persistence; atomic claim/idempotency; safe admin retry; admin persisted registration/email controls; immediate campaign delivery; no confirmation/campaign/operational-polling workers active.
- Reliability: lazy Prisma singleton, transaction boundaries around registration/delivery claim/admin retry/campaign start/retry, hard Resend timeout/AbortController with classification, graceful SIGTERM/SIGINT shutdown with forced timeout, request IDs, safe request logging, health/readiness checks.
- Production env validation: test/vulnerability flags rejected; production Cashfree/SMS requirements enforced; new HTTPS/non-local URL checks added and tested.
- Error handling: no stack/raw errors in production responses; Prisma connectivity errors mapped to 503.
- No retired workers/polling code or obsolete env vars reintroduced.

### Open backend findings

- **P1 SENDING crash recovery gap** (Section 4) — no safe runtime transition/reconciliation for stuck `SENDING` rows after process death/fallback failure; requires owner-approved recovery design/runbook or Admin recovery mechanism.
- **P1** public `/ready` exposure/cost and **P1** distributed rate-limit/Redis topology; **P2** client 30s timeout equals backend Resend 30s timeout + DB overhead (potential client abort before server completes; duplicate protection prevents duplicate send but UX/ambiguity handling should align).
- **P2** production `NODE_ENV=production` hard-requires Cashfree production credentials and non-mock SMS (`PAYMENT_GATEWAY=cashfree`, `CASHFREE_ENABLED=true`, production Cashfree credentials, `SMS_PROVIDER` msg91/twilio with credentials). Waitlist-only production scope needs an explicit approved scope/config decision; do not bypass controls silently.
- **P2** no explicit direct-delivery kill switch beyond Admin email-disable setting/deployment env changes; owners should document incident procedure.

## 8. Customer Platform Readiness

### Verified

- Full test suite: **59 files / 271 tests passed** (includes new security headers loopback-origin assertion; Phase 25 was 270).
- TypeScript check passed; ESLint passed; Prettier CI file list passed; production build passed.
- Explicit waitlist CI contract/form subset: **10 files / 68 tests passed, 0 skipped**.
- Waitlist flows: validation, immediate accepted/failed/ambiguous outcomes, duplicate `ALREADY_REGISTERED`/`NOT_SENT`, admin email-disabled `REGISTERED`/`NOT_SENT`, closed `410`, rate-limit/Retry-After, malformed responses, loading/disabled/double-submit protection, accessibility labels/errors. New `WaitlistNextSteps` copy reflects direct delivery and test updated.
- Runtime config: `NEXT_PUBLIC_API_BASE_URL` required at request time, normalizes trailing slash; public waitlist uses `credentials: "omit"`; auth refresh client handles 401 refresh once, retries, clears invalid sessions.
- SEO metadata: root and `/waitlist` expose titles/descriptions/OpenGraph/Twitter metadata; page is statically prerenderable.
- Production build check with `NEXT_PUBLIC_API_BASE_URL=https://api.example.invalid/api/v1`:
  - Expected HTTPS API origin present in build chunks; no `http://localhost:5001` / `http://127.0.0.1:5001` configured API endpoint embedded.
  - Remaining `localhost` strings in `.next/static`/`.next/server` are generic error/help text/library URL-parser logic, not the configured API endpoint.
  - No server-only env secret values (`R2_*`, etc.) were found in `.next/static` or `.next/server`; only the intentionally public `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` value was found (public by design; restrict key/referrers appropriately). `.next/cache` on the build host contained cached local env material and must never be packaged/deployed.
- Hydration: fixed and verified in dev (localhost + 127.0.0.1) and production server render/hydration (Section 6).
- Production CSP: exact HTTPS API origin required; non-HTTPS/missing API yields fail-closed connect-src without wildcard; `'unsafe-eval'` only in dev; security headers present. Production CSP still has `'unsafe-inline'` and broad `img-src https:` (P2 owner acceptance/hardening).

### Open Customer findings

- **P2** refresh token persisted in `sessionStorage`; XSS-readable.
- **P2** production build-time validation of `NEXT_PUBLIC_API_BASE_URL` is not fail-fast (HTTP/missing yields fail-closed CSP at runtime); deployment must supply exact HTTPS `/api/v1` URL. Customer CI currently builds with `NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1`, which is a test build only and not a deployable production artifact (P2 CI fidelity).
- **P2/P3** browser-clock launch visibility, duplicate email-existence disclosure, static policy fallback, and responsive polish remain owner/product acceptance items; prior responsive audits/reports exist but no new full device-matrix browser pass was performed in Phase 26 (no visual layout regression detected in source/tests/build).
- **P2** CSP `'unsafe-inline'`/broad `img-src https:` remains.

## 9. Admin Panel Readiness

### Verified

- Full test suite: **58 files / 427 tests passed**; typecheck and test typecheck passed; ESLint passed (0 errors, 4 pre-existing warnings); production build passed; CI Prettier check passed; audit 0.
- Explicit waitlist CI administration/status subset: **14 files / 160 tests passed, 0 skipped**; includes auth/CSRF/session route tests, BFF validators/handlers, retry/delete/reconciliation UI, readiness, contract tests.
- Login/session: browser and curl BFF login returned 200; access/refresh cookies `HttpOnly`, `Secure` in production, `SameSite=Lax`; middleware protects pages and APIs; unauthenticated admin settings/readiness return 401; non-admin backend calls return 403 from role middleware (tested in Backend HTTP suite).
- BFF: server-only `BACKEND_API_URL`; route handlers validate responses; PATCH settings body parser rejects unknown fields; timeouts map to 504/503 safely; session refresh at-most-once retry; no secrets/tokens/claim tokens exposed to client DTOs.
- Persisted settings: fresh Admin login in Phase 26 returned `registrationEnabled=true` (source env, version 0) and `confirmationEmailsEnabled=true` (source database, version 2) from local PostgreSQL after Phase 25 toggle; readiness returned 200 ready; confirms persistence survives new sessions/restarts. Audit records remain 2. UI/refresh persistence was verified in Phase 25.
- Unauthorized access: admin-only routes enforce role at Backend; non-admin mutation tests pass; CSRF origin checks reject cross-origin mutations.

### Open Admin findings

- **P3** attempts denominator copy (`/ 5 maximum`) misleading for direct mode; existing test asserts it.
- **P2** Admin CSP also retains `'unsafe-inline'`; Admin edge/SSO/IP access restriction is recommended but not configured in repo.
- No live non-admin browser session mutation test was performed in Phase 26 (backend/Admin automated tests cover it); production admin account provisioning/seed procedure remains an owner task.

## 10. Database Migration Readiness

- **38 migrations** present in worktree, strictly sorted/unique, every directory has `migration.sql`, `migration_lock.toml` provider `postgresql`.
- Backend CI manifest contains all **38** migration names and SHA-256 hashes; verified **0 missing, 0 extra, 0 hash mismatches**.
- Fresh disposable PostgreSQL 16 replay (Docker `postgres:16-alpine`, isolated container removed after test):
  - `prisma migrate deploy`: **38/38 applied**, exit 0.
  - DB count 38, `finished_at` clean/0 unfinished/0 rolled back, checksums matched files 38/38.
  - Public tables 73; `PlatformRuntimeSettingKey` enum contains existing values plus `WAITLIST_REGISTRATION_ENABLED` and `WAITLIST_CONFIRMATION_EMAIL_ENABLED`.
  - Phase 24 integration test against fresh migrated DB: **6/6 tests passed, 0 skipped**.
- New migration is additive enum-only (`ALTER TYPE ... ADD VALUE IF NOT EXISTS`), no table/column/data deletion; safe fail-closed replay.
- Historical migration review: 1 `DROP TABLE` (`PasswordResetToken` replaced by OTP tables in `20260915103000_password_reset_otp`), 4 `DROP COLUMN` phone split in `20260915120000_split_phone_fields`, and 1 backfill `UPDATE` in `20261124120000_refresh_token_rotation`; no `DELETE FROM`/`TRUNCATE` in any migration. Those historical migrations are part of the 38 that replay cleanly on a fresh DB; any existing production DB preflight must account for their prior state.
- **Schema drift finding (P2/P3):** `prisma migrate diff --from-url <fresh migrated DB> --to-schema-datamodel prisma/schema.prisma --exit-code` exits 2 with two historic index-name truncation differences on `WaitlistConfirmationReconciliationEvent`:
  - `WaitlistConfirmationReconciliationEvent_actorUserId_createdAt_i` -> expected `..._actorUserId_created_idx`
  - `WaitlistConfirmationReconciliationEvent_registrationId_createdA` -> expected `..._registrationId_crea_idx`
    These pre-existed Phase 23F3B and are not caused by the Phase 24 enum migration. Do not rewrite applied migrations; decide whether to add a reviewed index-rename forward migration or explicitly accept the drift.
- Existing local DB `doot_pg_concurrency_test` remains at 38 migrations with Phase 25 rows preserved (2 registrations, 1 setting row v2, 1 campaign, 2 audit rows). No local/prod production reset or migration mutation occurred in Phase 26.

### Production migration execution checklist (owner/DB approval required)

1. Record exact release SHAs/artifact checksums and approve migration window/executor/rollback owner.
2. Verify production DB target identity/TLS/roles; use `DIRECT_URL`/migration role, not runtime pooler; disable public traffic/workers during migration.
3. Capture preflight: `_prisma_migrations` rows/checksums, schema drift, table/row counts, constraints/indexes, existing `LaunchCampaign`/waitlist data, active connections/locks.
4. Take/verify a restorable production backup/PITR marker; verify restore test evidence and RPO/RTO; do not run migrations without backup.
5. Apply only approved pending migrations with `prisma migrate deploy` (never `migrate dev`/`db push`/reset); monitor lock/latency; stop immediately on error and follow forward-fix/incident procedure.
6. Verify post-migration: 38 `_prisma_migrations` rows with matching checksums, enum values, schema diff expectations, constraints/FKs/indexes, Queue/campaign counts unchanged except approved backfill; smoke `/health`, `/ready`, policy/CORS.
7. Rollback strategy: additive changes allow app rollback/forward-fix; do not drop columns/enum values or restore destructively without DB-owner incident approval. For partial failure, stop writes, preserve evidence, restore only via verified backup/PITR in isolated instance and controlled cutover.
8. Record migration log/checksums and owner sign-off; do not deploy app requiring new enum/schema before migration verification.

## 11. Resend Production Readiness

- Code path: Resend client validates API key/sender config; hard request timeout/AbortController; provider message ID normalization; explicit permanent/retryable/ambiguous classification; idempotency key; no automatic retry on ambiguous outcomes; timeout/network/429/malformed/missing-ID tests pass.
- Provider message ID persistence verified in Phase 25 local real-send tests (two distinct message IDs) and user reported both delivered; duplicate protection and admin retry behavior verified.
- **Production domain verification not established by this audit:**
  - Resend domain status, DKIM selector/records, SPF/return-path and DMARC alignment for the production sender domain are not independently verifiable from the repository or local env. Prior reports (Phase 19E/19E2/20) note restricted API key prevented domain status verification; historical DNS observations are not fresh production evidence.
  - Local sender/key presence is not proof of production domain ownership or sending permission; code validates only email syntax for sender fields.
  - `EMAIL_FROM` takes precedence over `RESEND_FROM_EMAIL`; production must configure one canonical verified sender.
  - `WAITLIST_RESEND_WEBHOOK_ENABLED` defaults false; delivery webhooks/delivery-state tracking are disabled unless secret/config enabled and tested. Provider acceptance is not inbox delivery; `deliveredCount` remains 0 while untracked.
- Owner must verify in Resend dashboard/API (appropriate scope) and DNS console: verified sender domain, sending enabled, exact SPF/DKIM/DMARC records, production API key permissions/rotation, sender address, bounce/complaint/reconciliation operator access, and webhook decision/secret; then run approved staging smoke using a verified domain before production real sends. No DNS/Resend changes or real sends occurred in Phase 26.

## 12. Environment Configuration Readiness

### Verified configuration posture

- Required deployment-level keys documented: `DATABASE_URL`, `DIRECT_URL` (migration), `RESEND_API_KEY`, `EMAIL_FROM` or `RESEND_FROM_EMAIL`, `FRONTEND_URL`, `ADMIN_FRONTEND_URL`, `WAITLIST_LAUNCH_ENABLED`.
- Other required security/payment/SMS/provider keys remain in schema/examples: `JWT_ACCESS_SECRET`, refresh/rotation settings, `PROVIDER_CREDENTIALS_ENCRYPTION_KEY`, Cashfree credentials/URLs/environment/webhook, SMS provider credentials, Shiprocket/OAuth/R2/Google/VAPID/etc as applicable; production validation rejects mock/stub/dev flags.
- Exact origin validation: `FRONTEND_URL`/`ADMIN_FRONTEND_URL` exact scheme+host+port origin only, no path/query/fragment/credentials/wildcard; no wildcard CORS; Backend CORS exact allowlist; production now rejects HTTP/localhost origins and non-HTTPS Cashfree URLs (tests added).
- `WAITLIST_LAUNCH_ENABLED`: source default `false`; `.env.example` documents `true` for deployment example; local `.env` currently has `true` from prior local setup and was not modified in Phase 26. Production must explicitly set `true` only after launch approval; runtime Admin settings then control registration/email availability. Production launch remains **not activated**.
- No obsolete worker/rollout/operational-polling variables referenced in source/examples/workflows. No committed secrets in tracked files; env files ignored. Local `.env`/`.env.local` files must never be deployed; build cache and reports/logs must be excluded from artifacts.
- Local env files were not modified in Phase 26; hashes unchanged from Phase 25 baseline (`backend/.env` `8ab46b...`, `admin-panel/.env.local` `bc0c03...`, `customer-platform/.env.local` `5241e4...`).

### Owner production environment checklist (values via secret manager; never print)

- Backend: `NODE_ENV=production`; `PORT`; `TRUST_PROXY_HOPS` matching real proxy chain; `DATABASE_URL` (runtime pooler/restricted role, TLS), `DIRECT_URL` (migration role); `JWT_ACCESS_SECRET` (>=32 random chars); refresh/token/OTP expiry settings; `PROVIDER_CREDENTIALS_ENCRYPTION_KEY`; `RESEND_API_KEY` (production verified-domain key), `EMAIL_FROM` or `RESEND_FROM_EMAIL` (one canonical verified sender); `FRONTEND_URL`/`ADMIN_FRONTEND_URL` exact HTTPS production origins; `WAITLIST_LAUNCH_ENABLED=true` only after launch approval; decide/configure `WAITLIST_RESEND_WEBHOOK_ENABLED` + `RESEND_WEBHOOK_SECRET` if delivery tracking required; `REDIS_URL` for distributed rate limiting (recommended/required for multi-instance); `PAYMENT_GATEWAY=cashfree`, `CASHFREE_ENABLED=true`, `CASHFREE_ENVIRONMENT=production`, production Cashfree credentials and HTTPS `CASHFREE_RETURN_URL`/`CASHFREE_NOTIFY_URL`; SMS provider (`msg91`/`twilio`, not mock) + credentials; Shiprocket/Google/R2 credentials only if enabled; disable dev/mock/test flags.
- Customer Platform build/runtime: `NEXT_PUBLIC_API_BASE_URL=https://<API_HOST>/api/v1` (exact HTTPS, includes `/api/v1`); public Google Maps/OAuth/Cashfree checkout public flags as applicable; `R2_*` server-only secrets for upload routes; no `.env.local`/localhost build; `NODE_ENV=production`; configure production domain/TLS/CSP/headers and Google OAuth authorized origins if used.
- Admin Panel build/runtime: `BACKEND_API_URL=https://<API_HOST>` (origin only, no `/api/v1`/path; server-only); optional `BACKEND_REQUEST_TIMEOUT_MS`; production domain/TLS; edge access restriction recommended; no local admin credentials/test fixtures; production ADMIN account provisioned through approved secure process.
- Ownership/verification: all values stored in secret manager, rotation/access owners assigned, no local/test values reused, production env schema fails closed on missing/insecure values, and launch flag/Admin settings default state reviewed before opening traffic.

## 13. CI/CD Verification

### Workflows inspected

- `backend/.github/workflows/ci.yml`: triggers release/workspace/integration branches, PR release; `migration-manifest` verifies 38 migrations + SHA-256; `unit` checks out pinned sibling Admin/Customer SHAs via inputs/vars and secrets `ADMIN_PANEL_REPO_TOKEN`/`CUSTOMER_PLATFORM_REPO_TOKEN`, installs all repos, Prisma generate/validate, typecheck/lint/build/full tests, cross-app policy test with skip rejection; `postgres` runs fresh PostgreSQL migration deploy/checksum verification + Phase 24 DB integration test; `audit` runs runtime and full `npm audit --audit-level=high`.
- `customer-platform/.github/workflows/ci.yml`: installs reproducible lockfile, checks explicit Prettier list, lint, build, typecheck, full tests, explicit waitlist contract tests with skip detection.
- `admin-panel/.github/workflows/ci.yml`: installs reproducible lockfile, lint, build, typecheck, test typecheck, full tests, Prettier check, explicit waitlist admin/status tests with skip detection.
- Workflow YAML validated locally for all three; no hardcoded secrets observed; checkout actions use `persist-credentials: false`; read-only `permissions: contents: read`; no deployment jobs exist.

### Local equivalent verification

- Backend migration manifest script equivalent: **38 expected, 38 worktree, 0 missing/extra/mismatch**.
- Backend unit/typecheck/lint/build/test/audit/prisma checks all pass locally (Section 15); cross-app test **6/6 passed, 0 skipped**.
- Fresh disposable PostgreSQL replay and Phase 24 integration **6/6 passed** (Section 10).
- Customer CI Prettier list, lint, build, typecheck, full tests (59/271), explicit waitlist tests (10/68, no skip) pass.
- Admin CI Prettier, lint, build, typechecks, full tests (58/427), explicit waitlist tests (14/160, no skip) pass.
- Audit CI policy now passes locally: backend all/prod audit 0, customer/admin 0 (`npm ci --dry-run` pass all three).

### CI findings / blockers

- **P0** workflows/worktree source is not committed to release SHAs; Backend/Customer/Admin workflows appear untracked or staged-deleted relative to current Git index/HEAD; remote CI has not run on immutable release SHAs. `gh` is not installed and no push was authorized, so remote workflow results could not be checked. Local success cannot substitute for remote CI evidence.
- **P0** no deployment workflow/artifact promotion, environment approval gate, SBOM/provenance, or automated post-deploy verification exists in repos; deployment remains manual runbook + owner gates.
- **P1/P2** Backend CI unit job requires repository-scoped sibling checkout secrets/vars (`WAITLIST_ADMIN_PANEL_SHA`, `WAITLIST_CUSTOMER_PLATFORM_SHA`, tokens) that must be configured and verified; otherwise CI fails before tests.
- **P2** Backend `postgres` CI job runs only `tests/waitlist.phase24.postgres.integration.test.ts`, not all DB-gated suites in `backend/tests` (payment/auth/booking/provider integration tests require separate disposable setup); owner should approve expanding DB CI coverage.
- **P2** Customer CI builds with `NEXT_PUBLIC_API_BASE_URL=http://localhost:5000/api/v1`; this is a test build, not a deployable production artifact. Add a production-like HTTPS build check or explicit build-time config gate.
- **P3** GitHub Actions are pinned by major tags (`actions/checkout@v4`, `actions/setup-node@v4`) rather than commit SHAs; hardening not blocking local verification.

## 14. Operational Readiness

### Available

- Structured safe logging with request IDs and redaction; health/readiness endpoints; graceful SIGINT/SIGTERM shutdown with forced timeout and DB disconnect; Prisma connectivity error mapping; env validation fail-fast; admin audit log; Resend direct-delivery structured outcomes/conservative retry/reconciliation states; manual Admin refresh/retry/reconciliation operations; stale runbook exists in `docs/phase18i-deployment-rollback-and-production-smoke-test-runbook.md` and older Phase 22 monitoring guidance.

### Gaps (not operationally production-ready)

- **P0** no external monitoring/alerting/dashboards/on-call escalation configured in repo or verified; no log sink/retention/alert threshold implementation; no Sentry/APM/error monitoring integration verified.
- **P0** no verified production backup/PITR/restore rehearsal, RPO/RTO approval, or production DB preflight evidence; backup/DR gates remain owner tasks.
- **P0** deployment/rollback artifacts/process not verified: no release SHAs/artifacts/checksums; old runbook references removed workers and 35 migrations/obsolete env vars and is marked NOT EXECUTED; no evidence of deployment provider/config/restart policy.
- **P0** production domain/DNS/TLS/Resend verified sender/secret manager/provider credential provisioning not established; no production smoke or staging validation performed.
- **P1** `SENDING` crash recovery gap requires manual DB intervention; no automated or Admin recovery path for stale in-flight rows.
- **P1/P2** Resend failure visibility only local logs/Admin/readiness; no alerting on failed/reconciliation/ambiguous sends; delivery webhooks disabled; no provider dashboard/operator reconciliation access verified.
- **P1** `READY` endpoint unauthenticated/heavy; platform restart/readiness probe configuration must not use `/ready` as liveness during optional maintenance, and public exposure should be restricted.

### Operator recovery assessment

| Failure                    | Detect                                                                                | Recover                                                                     | Evidence / gap                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Backend downtime           | `/health` / platform health (if configured externally)                                | Restart/redeploy previous artifact                                          | Code graceful, but no external alerting/deployment evidence/known-good release artifact (P0)  |
| DB connectivity failure    | `/ready` 503 `database_unreachable`, 503 API errors/logs                              | Restore DB/network; verify schema/constraints; resume                       | No backup/PITR/restore rehearsal or alerting (P0); fail-closed code exists                    |
| Resend API failure         | Structured logs, `FAILED`/`RECONCILIATION_REQUIRED`, Admin detail, readiness counters | Admin retry only for safe FAILED; manual reconciliation for ambiguous       | Alerting missing; `SENDING` crash gap (P1); production domain/keys unverified                 |
| Invalid environment config | Startup validation throw/log                                                          | Fix env via approved secret process, restart                                | Fail-fast validation works; production config/secret provisioning not verified                |
| Failed deployment          | No automated deploy pipeline                                                          | Manual rollback runbook                                                     | Runbook outdated (workers/35 migrations) and untested (P0)                                    |
| Migration failure          | Prisma deploy output/_prisma_migrations                                               | Stop writes, preserve evidence, forward-fix/restore via approved DB process | Fresh replay works; production backup/rollback rehearsal absent (P0); 2 historical diff items |

## 15. Regression Test Results

All tests below were executed in Phase 26. No real email was sent; mocked/in-memory/transport-mocked tests only. Backend full unit command used sanitized env and `WAITLIST_LAUNCH_ENABLED=false`; DB integration used fresh disposable PostgreSQL container.

### Backend

| Check                                                   | Result                                                                        |
| ------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Full unit suite                                         | **270 files passed / 7 skipped (277); 1844 tests passed / 32 skipped (1876)** |
| Change vs Phase 25 (1832 passed)                        | **+12 tests** (new production URL/security tests); no regressions             |
| Cross-application policy test                           | **6/6 passed, 0 skipped**                                                     |
| Fresh disposable PostgreSQL migration replay            | **38/38 applied; checksums 38/38 match; 0 unfinished/rolled back**            |
| Phase 24 PostgreSQL integration test on fresh replay DB | **6/6 passed, 0 skipped**                                                     |
| `tsc --noEmit`                                          | Passed                                                                        |
| ESLint                                                  | Passed (0 errors; 43 pre-existing warnings)                                   |
| Build (`prisma generate && tsc`)                        | Passed                                                                        |
| Prisma validate                                         | Passed                                                                        |
| `npm audit` (all + `--omit=dev`)                        | **0**                                                                         |
| Prettier changed files                                  | Passed                                                                        |
| `npm ci --dry-run`                                      | Passed                                                                        |

During remediation, the initial full run had 1 failure in `tests/cashfree-production-config.test.ts` because that test inherited local `http://localhost` URLs from the process environment and correctly hit the new production HTTPS guard. The synthetic test fixture was updated to production-safe HTTPS origins; targeted and full suites then passed. This was a test-fixture adjustment enforcing the new safety rule, not a production behavior regression.

### Customer Platform

| Check                                        | Result                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Full suite                                   | **59 files / 271 tests passed**                                                                                  |
| Explicit waitlist CI subset                  | **10 files / 68 tests passed, 0 skipped**                                                                        |
| TypeScript                                   | Passed                                                                                                           |
| ESLint                                       | Passed                                                                                                           |
| Production build (HTTPS API env)             | Passed                                                                                                           |
| CI Prettier list                             | Passed (after formatting `waitlist.api.test.ts`)                                                                 |
| `npm audit`                                  | **0**                                                                                                            |
| `npm ci --dry-run`                           | Passed                                                                                                           |
| Dev hydration (localhost + 127.0.0.1)        | Passed (hasOnSubmit, HMR 101, 0 console errors)                                                                  |
| Production server hydration (127.0.0.1:3101) | Passed (0 console errors)                                                                                        |
| Production output scan                       | No configured localhost API URL; no server-only local secrets in static/server; generic localhost strings remain |

### Admin Panel

| Check                                                 | Result                                                   |
| ----------------------------------------------------- | -------------------------------------------------------- |
| Full suite                                            | **58 files / 427 tests passed**                          |
| Explicit waitlist CI subset                           | **14 files / 160 tests passed, 0 skipped**               |
| TypeScript + test typecheck                           | Passed                                                   |
| ESLint                                                | Passed (0 errors, 4 pre-existing warnings)               |
| Production build                                      | Passed                                                   |
| CI Prettier check                                     | Passed                                                   |
| `npm audit`                                           | **0**                                                    |
| `npm ci --dry-run`                                    | Passed                                                   |
| Fresh BFF login + persisted settings read + readiness | Passed (settings confirmationEmailsEnabled DB version 2) |

### Local runtime state after Phase 26

- Backend `/health` 200, `/ready` 200; Customer dev `/waitlist` 200; Admin dev 200.
- Local DB preserved: 38 migrations, 2 registrations both `SENT`, 2 distinct provider message IDs, 1 runtime setting (`WAITLIST_CONFIRMATION_EMAIL_ENABLED=1 version=2`), 1 existing campaign, 2 runtime-setting audits. No Phase 26 registration/email/delete/reset occurred.

## 16. All Files Changed

### Source/config/test changes (safe remediations)

**Backend**

- `backend/package.json` — added dependency overrides (`deepmerge-ts`, `effect`, `glob`, `minimatch`).
- `backend/package-lock.json` — regenerated lockfile for overrides; `npm ci --dry-run`/audit pass.
- `backend/src/config/cors.config.ts` — added `isSecureProductionUrl` / `isSecureProductionOrigin` HTTPS/non-local validation helpers.
- `backend/src/config/env.ts` — production URL checks for frontend/admin/Cashfree URLs.
- `backend/tests/env.production-safety.test.ts` — production HTTPS/non-local URL rejection tests.
- `backend/tests/env.waitlist-launch.test.ts` — production frontend/admin URL rejection tests.
- `backend/tests/cashfree-production-config.test.ts` — production-safe HTTPS URL fixtures for tests.

**Customer Platform**

- `customer-platform/next.config.ts` — added loopback `allowedDevOrigins` for dev hydration/HMR.
- `customer-platform/src/lib/security/security-headers.test.ts` — regression assertion for loopback dev origins.
- `customer-platform/src/waitlist/components/WaitlistNextSteps.tsx` — direct-delivery copy fix.
- `customer-platform/src/waitlist/components/WaitlistNextSteps.test.ts` — updated copy assertions.
- `customer-platform/src/api/waitlist/waitlist.api.test.ts` — Prettier formatting only (no behavior change).

**Docs created**

- `backend/docs/phase26-release-readiness-baseline.md` — pre-remediation baseline.
- `backend/docs/phase26-production-readiness-and-release-gate-audit-report.md` — this report.

### Local/outside-repo artifacts (not production)

- Evidence logs under `/tmp/opencode/phase26-*.log` / JSON audit captures.
- Temporary disposable PostgreSQL container for fresh replay only (removed after test).
- No `.env` / `.env.local` files modified; no package changes in Customer/Admin (existing lockfiles untouched); no migrations modified/added; no commits/pushes/deploys.
- Pre-existing uncommitted user work in all three repositories was preserved.

## 17. All Remaining Findings (P0 / P1 / P2 / P3)

### P0 — Critical Release Blockers

| ID   | Finding                                                                                   | Evidence                                                                                                                                                             | Repo/files                              | Remediation                                                                                                                                                          | Verification                                                         | Owner action                                                                                                  |
| ---- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| P0-1 | No committed reproducible release candidate / immutable SHAs                              | Dirty trees; Backend/Customer/Admin workflows untracked or staged-deleted in index; HEAD lacks waitlist release source/migrations; no branch commit; remote CI unrun | All repos /.github/workflows, Git state | Execute owner-approved release manifest/commit procedure (Phase 23F3A/F3B), create clean release SHAs/tags, run CI on exact SHAs                                     | Local checks pass only; remote CI unavailable (`gh` absent, no push) | Approve release commits, CI secrets/vars, push/PR/CI execution; no release without green SHA                  |
| P0-2 | Production monitoring/alerting/on-call absent                                             | No alert config/dashboards/on-call in repo; Phase 22/Phase 18I note absence; logs only stdout                                                                        | Infra/ops; backend logging/readiness    | Configure external monitoring/alerting, dashboards, log retention, on-call/incident ownership, alert thresholds; test in staging                                     | Not performed                                                        | Assign owners/providers/thresholds and provide evidence                                                       |
| P0-3 | Production backup/PITR/restore and DB migration preflight unverified                      | No production backup/restore rehearsal or production DB metadata; only local/fresh disposable replay; runbook gates state NOT EXECUTED                               | DB/ops; migration docs                  | Verify provider backups/PITR, restore rehearsal, RPO/RTO, prod read-only preflight, approve migration window/rollback                                                | Fresh disposable replay passed; production evidence unavailable      | Approve DB access, backup/restore verification, migration batch/window                                        |
| P0-4 | Production environment/hosting/DNS/TLS/Resend domain and secrets not provisioned/verified | Local env only; no production project/domain/DNS/TLS/secret manager; Resend domain/DKIM/SPF/DMARC/DKIM selector/dashboard access not independently verified          | Infra/email; env examples               | Provision production domains/TLS/DNS, secret manager values, verified Resend sender domain/DNS records, production provider creds; verify no localhost/test values   | Local env validation tests pass; production values not checked       | Provide/verify production domains, secrets, sender domain/DNS/Resend dashboard evidence, provider credentials |
| P0-5 | Production deploy/rollback/artifact process not ready                                     | No deployment workflow/artifact checksums/SBOM; runbook stale references retired workers/35 migrations; no known-good rollback artifact rehearsal                    | Ops/CI; runbook/docs                    | Update runbook to Phase 24 architecture (38 migrations/no waitlist workers), create reproducible artifacts/checksums, stage/rollback rehearsal, define release gates | Local builds pass; no deployment/staging/rollback rehearsal          | Approve deployment topology, staging validation, artifact/release process, rollback owner                     |

### P1 — High-Priority Release Blockers

| ID   | Finding                                                                                | Evidence                                                                                                                                                              | Repo/files                                                                                                                             | Remediation                                                                                                                                                      | Verification                                                                     | Owner action                                                                      |
| ---- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| P1-1 | Stuck `SENDING` confirmation crash recovery gap                                        | Direct delivery claim/prepare can leave `SENDING`; Admin delete blocks in-flight; reconciliation handles only `FAILED` ambiguous; no worker recovery                  | `waitlist.direct-email.service.ts`, `waitlist.registration.repository.ts`, `waitlist.admin.repository.ts`, `waitlist.admin.service.ts` | Implement/approve safe stale-SENDING recovery (Admin operation and/or startup-safe transition using pre/post submission markers), audit and reconciliation tests | Mocked/direct tests cover normal failures but not process-crash SENDING recovery | Approve recovery policy/design; keep public traffic gated until resolved/accepted |
| P1-2 | Distributed rate limiting depends on optional Redis; proxy topology/WAF not verified   | Local env has no `REDIS_URL`; production without Redis uses per-instance memory and logs error; `TRUST_PROXY_HOPS` must match real host                               | `core/middleware/rate-limit.ts`, env                                                                                                   | Configure/verify Redis (or approved edge limiting), `TRUST_PROXY_HOPS`, WAF/bot protection, load-test multi-instance behavior                                    | Redis/proxy unit tests pass; production topology not tested                      | Provide production topology/Redis and security-layer approval                     |
| P1-3 | Production `NODE_ENV=production` requires Cashfree production + non-mock SMS scope     | Env validation rejects stub/mock; owner deployment scope may be waitlist-only                                                                                         | `backend/src/config/env.ts`, env tests                                                                                                 | Decide production scope: provision real Cashfree/SMS or approve scoped config change without weakening controls                                                  | Validation tests pass; production scope unset                                    | Business/security owner decision                                                  |
| P1-4 | Public unauthenticated `/ready` exposes internals and is DB-heavy                      | `app.ts` route returns schema/queue/worker metadata, no auth/cache/rate limit; many DB queries                                                                        | `backend/src/app.ts`, `waitlist.readiness.*`                                                                                           | Restrict at edge/proxy, add rate limit/cache/auth as appropriate; use `/health` for public liveness                                                              | Readiness tests pass; production exposure policy unset                           | Infra/backend approval                                                            |
| P1-5 | CSP `'unsafe-inline'`/broad `img-src https:` and Customer sessionStorage refresh token | `customer-platform/next.config.ts` CSP; `src/auth/session.ts` sessionStorage; Admin CSP similarly                                                                     | Customer/Admin security configs/auth                                                                                                   | Accept documented risk or harden nonce/hash CSP, narrow img-src, migrate customer auth to HttpOnly cookie plan                                                   | Security-headers tests pass; no production CSP acceptance signed                 | Security owner acceptance or remediation plan                                     |
| P1-6 | Production Resend domain authentication/delivery observability unverified              | No production domain/SPF/DKIM/DMARC/DKIM selector/dashboard evidence; webhook disabled; local Phase 25 sends only local provider acceptance + user inbox confirmation | Resend/env/docs                                                                                                                        | Verify Resend verified domain/DNS/key scope; decide webhook/secret/alerting/reconciliation operator access; test staging domain delivery                         | Local provider acceptance verified; production domain unverified                 | Email/DNS/owner verification and approval                                         |
| P1-7 | Launch/product/privacy decisions unresolved                                            | Browser-clock visibility, duplicate email-existence disclosure, static policy fallback; no WAF/CAPTCHA/anti-enumeration; client/server timeout mismatch 30s/30s       | Customer waitlist/home; API client; backend Resend timeout                                                                             | Document owner acceptance or implement server-time/captcha/anti-enumeration; align timeout margin; test                                                          | Existing tests pass; decisions absent                                            | Product/security/legal owner decisions                                            |
| P1-8 | Client timeout equals backend provider timeout                                         | `DEFAULT_TIMEOUT_MS=30_000`; `RESEND_SEND_TIMEOUT_MS` default 30s plus DB work                                                                                        | Customer `src/api/client.ts`, Backend `env.ts`                                                                                         | Increase/align client timeout above backend+finalize margin or surface explicit ambiguous/retry state                                                            | Timeout tests pass individually; alignment not implemented                       | Engineering/product decision                                                      |

### P2 — Important but Manageable

| ID   | Finding                                                     | Evidence                                                                                                                                                               | Repo/files                               | Remediation                                                                                                               | Verification                                                         | Owner action                                  |
| ---- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------- |
| P2-1 | Two historic index-name drift differences                   | `prisma migrate diff` exit 2 with renamed index expectations on `WaitlistConfirmationReconciliationEvent`                                                              | `prisma/migrations`, `schema.prisma`     | Do not rewrite applied migrations; decide forward migration rename or documented acceptance                               | Fresh replay/checksums pass; diff reports 2 index names              | DB owner decision before production migration |
| P2-2 | CI workflow/release coverage gaps                           | Backend CI runs only Phase 24 DB test not all DB suites; Customer CI builds with localhost API URL; no deploy workflow/artifact provenance; action tags not SHA-pinned | `.github/workflows/*`, package scripts   | Expand approved DB CI suite, production-like Customer HTTPS build check, pin action SHAs, add artifact/release process    | Workflow YAML valid; local equivalents pass                          | CI/platform owner approval                    |
| P2-3 | Build cache/artifact hygiene                                | `.next/cache/turbopack` contained local R2 env values; `.env.local`/logs must not ship; static/server showed only public NEXT_PUBLIC key                               | Customer build dir/ignored env/artifacts | Exclude `.next/cache`, env files, logs/reports/test artifacts from deployed bundles; verify built artifact contents in CI | Static/server scan clean for server-only secrets; cache caveat found | Ops/release packaging                         |
| P2-4 | Admin attempts denominator copy misleading                  | UI/test show `/ 5 maximum` while direct retry resets attempts and has no automatic 5-attempt cap                                                                       | Admin detail/tests                       | Change copy to count attempts or explain manual direct retry                                                              | Tests currently assert old copy; update needed                       | Product/UI owner                              |
| P2-5 | Admin CSP/access restriction; production admin provisioning | Admin CSP allows unsafe-inline; no edge/SSO/IP restriction config; no production admin provisioning evidence                                                           | Admin config/ops                         | Harden CSP; add access restriction; secure production admin provisioning                                                  | Local admin tests pass                                               | Security/ops owner                            |
| P2-6 | Customer responsive/browser matrix not re-run exhaustively  | Prior responsive reports exist; Phase 26 tested hydration/build/static; no full device matrix                                                                          | Customer UI                              | Run staging/Playwright/device matrix before release                                                                       | Local pages/tests pass                                               | QA/owner                                      |

### P3 — Improvement

- Admin attempts copy (P3/P2 as above); docs/runbooks cleanup to remove obsolete worker/35-migration references; GitHub Actions pinning/SBOM/provenance; log retention/metrics alerts tuning; clean up build cache handling; formal privacy/data-retention policy.

## 18. Owner Decisions Required

1. **Release baseline:** approve clean release commits/branches/tags/SHAs in all three repos from the intended source; resolve pre-existing staged index inconsistencies without discarding user work; approve push/PR and remote CI execution.
2. **Security/operational sign-off:** assign monitoring/alerting/on-call/log-retention owners and thresholds; verify production backup/PITR/restore rehearsal and incident/rollback roles.
3. **Database:** authorize production read-only preflight, backup verification, approved migration window; decide forward migration vs acceptance for the two historic index-name drift differences; approve rollback/forward-fix authority.
4. **Production environment/credentials:** provision domains/TLS/DNS, secret-manager values, production Admin provisioning, who owns rotation; decide waitlist-only vs full platform scope for payments/SMS (`NODE_ENV=production` requirements).
5. **Resend:** verify production sender domain/Resend account status, SPF/DKIM/DMARC/DKIM selector/key permissions, sender identity; decide webhook/delivery-observability activation and operator dashboard reconciliation access; approve any staging/production smoke sends separately (Phase 25 send limit does not authorize Phase 26/production sends).
6. **Rate limiting/topology:** provide production Redis/multi-instance topology and `TRUST_PROXY_HOPS`; approve edge/WAF/public `/ready` exposure policy.
7. **Product/security decisions:** accept or remediate `SENDING` crash recovery, timeout alignment, CSP residuals, Customer sessionStorage refresh token, browser-clock visibility, duplicate disclosure, static policy fallback; update Admin copy/access restrictions.
8. **Deployment/launch:** approve updated release/rollback runbook, staging validation, production deployment and explicit `WAITLIST_LAUNCH_ENABLED=true` activation only after all gates pass.

## 19. Exact Next Steps Before Production Deployment

1. Resolve/record owner decisions in Section 18; freeze scope.
2. Create approved clean release commits/tags/SHAs from the preserved worktree changes (including Phase 24–26 changes) using the owner-approved release manifest procedure; ensure all migrations/workflows/env examples/tests are tracked and no unintended files are included.
3. Provision and verify production domains/TLS/DNS, Resend verified sender domain/DKIM/SPF/DMARC/key permissions, secret-manager values, Redis/proxy topology, and production provider credentials; run production config validation without exposing secrets.
4. Update deployment/rollback/incident runbooks for the Phase 24 architecture (38 migrations, no waitlist workers/rollout variables, direct delivery, Admin runtime controls, static `/ready` campaign worker) and define monitoring/alerting/on-call.
5. Verify production DB backup/PITR/restore and run read-only migration/schema/data preflight; approve migration window and resolve/accept the two historical index-name drift items.
6. Deploy approved Backend (with runtime controls/migrations verified), then Customer Platform (HTTPS API URL, CSP/TLS, no `.next/cache`/env artifacts), then Admin Panel (server-only HTTPS `BACKEND_API_URL`, secure admin provisioning, access restriction), with traffic gated until checks pass.
7. Execute remote CI on exact release SHAs (all three workflows, audit clean, fresh disposable PostgreSQL replay/Phase 24 integration, cross-app contract tests); do not rely solely on local runs.
8. Run approved staging validation: health/ready, exact-origin CORS/CSP, registration/duplicate/closed/email-disabled paths with mocked/fake provider first, Admin auth/session/CSRF/settings persistence, rollback/database failure drills, logging redaction check.
9. Only after all gates and separate approval: verify production Resend staging smoke with approved recipient(s), then set `WAITLIST_LAUNCH_ENABLED=true`/opened public traffic deliberately with rollback commander on standby; keep campaign sending off unless separately approved.
10. Monitor launch, record deployment/artifact/evidence log, and retain Phase 24/25 verified architecture unchanged unless a new approved remediation is needed.
