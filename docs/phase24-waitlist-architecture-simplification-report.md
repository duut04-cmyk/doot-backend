# Phase 24 — Waitlist Architecture Simplification Report

**Date:** 2026-12-30
**Scope:** Backend, Customer Platform, Admin Panel, env/config cleanup, database migration, tests, CI workflow consistency
**Verdict:** Phase 24 implementation is complete in the working trees and all executed verification passed. Release is still not claimed or authorized: pre-existing Phase 23E hydration issue, unapplied existing/local database migration, uncommitted worktree state, and the existing dependency audit gate remain blockers.

---

## 1. Original vs Final Architecture

### Original (pre-Phase 24)

- Public waitlist registration persisted a registration and left confirmation email delivery to a continuously running confirmation-email polling worker.
- A separate campaign worker polled queued campaign recipients and delivered announcement emails asynchronously after an admin clicked start/retry.
- Operational tracking/polling was driven by a background operational polling service and lock/lease timer.
- Startup wiring depended on worker bootstrap/rollout configuration (confirmation worker enabled/disabled, campaign worker enabled/disabled, rollout allowlists/auto-rollout settings, worker polling/batch/retry/lease settings, operational polling settings).
- Confirmation email readiness and admin readiness UI were built around background worker health and queues.
- There were no persisted admin runtime controls for closing waitlist registration or pausing confirmation email delivery independently of deployment configuration.

### Final (Phase 24)

- **Registration confirmation emails:** delivery is attempted directly on the public registration request path after the registration transaction commits. There is no confirmation-email worker polling loop.
- **Campaign emails:** campaign start and failed-recipient retry remain authenticated admin operations; the admin request snapshots/requeues recipients and immediately processes due recipients through the configured `WaitlistCampaignEmailSender`. There is no campaign worker.
- **Operational tracking:** the operational polling service/lock/timer startup was removed. Existing authenticated manual/admin operational refresh APIs remain available; no background polling runs.
- **Startup:** Backend no longer starts confirmation-email, campaign, or operational-polling workers. Only the unrelated payment-domain `refundReconciliationScheduler` remains in `src/server.ts` (retained outside Phase 24 waitlist scope; started only when its own env flag is enabled).
- **Admin controls:** authenticated Admin Frontend controls call Backend admin settings APIs. Settings are persisted in the existing `PlatformRuntimeSetting` table using two additive enum keys; admin can independently close/open waitlist registration and disable/enable confirmation emails. Controls are Backend-enforced and version-checked.
- **Readiness compatibility:** the existing readiness response shape is retained for Admin compatibility. `workers.campaign` is a static retired/disabled readiness object; it does not block readiness. `directEmailDelivery` remains `{ mode: "direct", provider: "resend" }`.
- **Deployment gate:** `WAITLIST_LAUNCH_ENABLED` remains the deployment-level launch gate. Runtime registration/email availability comes from persisted admin settings (default enabled when rows are absent).

---

## 2. Workers, Services, and Env Vars Removed

### Retired code removed

- `backend/src/modules/waitlist/waitlist.confirmation-email.worker.ts`
- `backend/src/modules/waitlist/waitlist.campaign.worker.ts`
- `backend/src/modules/waitlist/waitlist.worker-bootstrap.ts`
- `backend/src/modules/waitlist/waitlist.maintenance-scope.ts`
- `backend/src/modules/operations/operational-polling.service.ts`
- `backend/src/modules/operations/operational-polling.lock.ts`
- `backend/src/modules/operations/operational-polling.repository.ts`
- Worker-only rollout/claim methods were removed from `waitlist.registration.repository.ts`, `waitlist.confirmation-email.policy.ts`, `waitlist.webhook.repository.ts`, and the in-memory registration helper.
- `src/server.ts` no longer imports/starts waitlist/operational polling workers.
- `src/modules/waitlist/waitlist.readiness.repository.ts` / `waitlist.readiness.ts` no longer depend on rollout configuration or live worker timers; campaign worker readiness is static retired/disabled.
- Retired worker/campaign/rollout tests were removed and replaced with direct-delivery and Phase 24 coverage.
- Operational polling lock/repository tests and pre-confirm polling mapping test were removed; `shiprocket-pre-confirm-tracking.test.ts` now asserts background polling is retired while preserving status-eligibility coverage.

### Retired env keys removed from active config/examples/local env

Waitlist confirmation/campaign workers, rollout controls, operational polling, and pre-confirm polling keys are no longer used by runtime configuration:

- `WAITLIST_CONFIRMATION_EMAIL_WORKER_ENABLED`
- `WAITLIST_CONFIRMATION_EMAIL_POLL_INTERVAL_MS`
- `WAITLIST_CONFIRMATION_EMAIL_BATCH_SIZE`
- `WAITLIST_CONFIRMATION_EMAIL_LEASE_MS`
- `WAITLIST_CONFIRMATION_EMAIL_MAX_ATTEMPTS`
- `WAITLIST_CONFIRMATION_EMAIL_RETRY_BASE_MS`
- `WAITLIST_CONFIRMATION_EMAIL_RETRY_MAX_MS`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_ENABLED`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_ALLOWLIST`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_AUTO_NEW_REGISTRATIONS_ENABLED`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_KEY`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_START_AT`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_END_AT`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_MAX_JOB_AGE_MS`
- `WAITLIST_CONFIRMATION_EMAIL_ROLLOUT_MAX_JOBS`
- `WAITLIST_CAMPAIGN_WORKER_ENABLED`
- `WAITLIST_CAMPAIGN_WORKER_POLL_INTERVAL_MS`
- `WAITLIST_CAMPAIGN_WORKER_BATCH_SIZE`
- `WAITLIST_CAMPAIGN_WORKER_LEASE_MS`
- `WAITLIST_CAMPAIGN_WORKER_MAX_ATTEMPTS`
- `WAITLIST_CAMPAIGN_WORKER_RETRY_BASE_MS`
- `WAITLIST_CAMPAIGN_WORKER_RETRY_MAX_MS`
- `OPERATIONAL_POLLING_ENABLED`
- `OPERATIONAL_POLL_INTERVAL_MS`
- `OPERATIONAL_POLL_BATCH_SIZE`
- `OPERATIONAL_POLL_CLAIM_LEASE_MS`
- `OPERATIONAL_POLL_CLAIM_RENEW_INTERVAL_MS`
- `SHIPROCKET_PRE_CONFIRM_TRACKING_POLL_ENABLED`

`src/config/env.ts` and `.env.example` were cleaned of operational polling settings; `.env.example` now documents that background waitlist/operational workers are retired and must not be re-added. Backend CI removed obsolete worker-related test assumptions.

### Local `.env` cleanup

- Removed only retired worker/polling/rollout keys from local `backend/.env`; no values were printed and no production secrets were modified.
- New local `.env` SHA-256 after cleanup: `8ab46b819879c12d8f9f660d2c07dbf360aeb5b784e1e31d570299c9dd09419e`.
- Backup of the original environment/pre-Phase-24 evidence remains outside the repository under `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z`.
- Existing local `.env` values for unrelated settings were preserved; no production deployment configuration was changed. Tests were run with sanitized env and `WAITLIST_LAUNCH_ENABLED=false`.
- `.env.example` sets `WAITLIST_LAUNCH_ENABLED=true` as the documented deployment gate example; source default remains `false`, and runtime availability is further controlled by persisted admin settings.

---

## 3. Retained Env Vars

### Task-scoped deployment/waitlist env vars retained

- `DATABASE_URL` — runtime database connection
- `RESEND_API_KEY` — Resend API credential for email delivery
- `EMAIL_FROM` / `RESEND_FROM_EMAIL` — accepted sender address aliases
- `FRONTEND_URL` — exact customer browser origin
- `ADMIN_FRONTEND_URL` — exact admin browser origin
- `WAITLIST_LAUNCH_ENABLED` — explicit deployment-level launch gate (source default `false`)
- `WAITLIST_RESEND_WEBHOOK_ENABLED` and `RESEND_WEBHOOK_SECRET` remain for the existing optional Resend webhook feature (not a background worker/rollout control)

### Other required env vars preserved unchanged

Security/auth (`JWT_ACCESS_SECRET`, refresh/session settings, CORS origins, password-reset OTP settings, provider credential encryption), payment/Cashfree, Shiprocket, MSG91/Twilio SMS, R2/object storage, feature flags not related to waitlist workers, and test/development settings remain supported. No production secrets were changed.

### Env validation changes

- Launch validation no longer requires worker enablement or rollout configuration. With `WAITLIST_LAUNCH_ENABLED=true`, required operational config is database, Resend key, sender address, and exact customer/admin origins.
- Backend tests pass with `WAITLIST_LAUNCH_ENABLED=false` and no worker env vars.
- Server lifecycle test verifies the isolated Backend starts and shuts down gracefully on `SIGTERM`/`SIGINT` without confirmation/campaign worker startup.

---

## 4. Admin Controls

### Backend APIs (authenticated ADMIN-only)

Routes are mounted under the existing admin waitlist router which applies `authenticate` + `requireRole("ADMIN")`:

- `GET /api/v1/admin/waitlist/settings`
  - Returns `registrationEnabled`, `confirmationEmailsEnabled`, `versions`, per-setting `states` (`value`, `source`, `version`, `restartRequired: false`, optional storage/invalid flags), and `checkedAt`.
- `PATCH /api/v1/admin/waitlist/settings`
  - Strict Zod body: optional booleans `registrationEnabled`, `confirmationEmailsEnabled`; optional `expectedVersions` object; at least one setting required; unknown fields rejected.
  - Persists to `PlatformRuntimeSetting` using existing versioned update/create methods and writes an admin audit entry (`action: PLATFORM_RUNTIME_SETTING_UPDATED`, `resourceType: PLATFORM_RUNTIME_SETTING`, scope `waitlist`).
  - Optimistic concurrency: stale `expectedVersions` returns `409 CONFLICT` without mutating settings.
  - Storage unavailable returns `503` safe error; invalid stored integer values are ignored with default `true` plus `invalidStoredOverride`.
  - No secrets/config values are exposed or accepted.

### Admin Panel (Admin Frontend + BFF)

- Added validated BFF route and handler: `GET/PATCH /api/waitlist/settings` -> Backend `/api/v1/admin/waitlist/settings`.
- Added strict response validation for settings payloads (booleans/version/state consistency).
- Added BFF PATCH body parser that allows only approved fields (`registrationEnabled`, `confirmationEmailsEnabled`, `expectedVersions`) and rejects unknown fields before forwarding.
- Added `WaitlistOperationalControls` on the Admin waitlist page:
  - Shows whether registration is Open/Closed and confirmation emails Enabled/Disabled.
  - Provides authenticated toggle actions with optimistic version metadata, loading/error/notice states, and refresh on conflict.
  - Explains closing registration does not delete registrations and disabling emails still saves new registrations without sending confirmations.
- Updated Admin copy so campaign start/retry and confirmation retry messaging describes immediate/admin-triggered delivery instead of background workers; readiness panel states workers are retired; legacy rollout field labeled as legacy.
- Existing Admin campaign/readiness/retry functionality remains available.

### Public registration behavior under controls

- Registration closed (`registrationEnabled=false`): public registration rejects with `410 WAITLIST_REGISTRATION_CLOSED`; no registration row is created and no email sender is called.
- Registration open + confirmation emails disabled: registration row is created with `status=REGISTERED`; response is `{ status: "REGISTERED", confirmationEmail: "NOT_SENT" }`; no email sender is called. Stored confirmation state is `FAILED` with `confirmationEmailErrorCode=WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED`, attempts 0.
- Customer Platform accepts `NOT_SENT` as a valid success outcome for `REGISTERED` and displays an appropriate explained message; existing duplicate/`ACCEPTED`/`FAILED`/`RECONCILIATION_REQUIRED` behavior remains intact.
- Settings storage fallback: if operational settings read fails, `WaitlistService` logs a warning and falls back to defaults (registration/email enabled) subject to existing cutoff logic, so registration does not silently flip state on transient storage error.

---

## 5. Delivery, Failure, and Retry Design

### Direct confirmation delivery (public registration)

1. Validate/trim input, normalize email, read operational settings.
2. Enforce admin registration toggle and registration cutoff before creating a row.
3. Create registration transactionally with confirmation state:
   - enabled: `PENDING`
   - admin-disabled: `FAILED` + `WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED`
4. If duplicate email: return `ALREADY_REGISTERED` + `NOT_SENT`, no new send.
5. If admin-disabled: return `REGISTERED` + `NOT_SENT`, no send.
6. Otherwise invoke `WaitlistDirectConfirmationEmailDelivery.deliverForRegistration` directly after commit:
   - Atomically claims the registration with a per-attempt claim token.
   - Prepares submission identity/fingerprint/cutoff safeguards.
   - Calls existing `EmailService.sendWaitlistConfirmationEmail` (Resend-backed, mocked in tests) with provider idempotency key.
   - Persists `SENT`/provider message ID or structured failure state (`FAILED`, error code/message, attempts, timestamps).
   - Ambiguous/timeout/unknown outcomes are preserved as `RECONCILIATION_REQUIRED` or stored reconciliation states rather than reported as confirmed sends.
7. Response returns the truthful direct-delivery outcome (`ACCEPTED`, `FAILED`, `RECONCILIATION_REQUIRED`; or `NOT_SENT` for duplicate/admin-disabled).

### Admin confirmation retry

- Existing authenticated admin retry API remains FAILED-only.
- Admin-disabled failed rows are explicitly retryable even without submission fingerprint/timestamp so an admin can retry after re-enabling emails.
- Ambiguous/reconciliation-required and legacy/payload-mismatch/idempotency-window-expired failures remain blocked with existing safe error codes.
- Retry atomically resets `FAILED -> PENDING` with attempts 0 and then performs one direct delivery attempt on the admin request path; the response reports the refreshed persisted state. No background worker is involved.

### Campaign delivery (authenticated admin start/retry)

- Campaign start remains blocked before the launch boundary (`WAITLIST_CAMPAIGN_NOT_YET_LAUNCHED` semantics preserved), and concurrent starts remain safe: only one transaction claims `QUEUED` and snapshots eligible recipients; repeat start returns existing-state response without duplicate recipients.
- After snapshot/claim, the admin request immediately processes due recipients via `claimDueCampaignRecipients` (atomic lease/claim tokens) and the configured `WaitlistCampaignEmailSender`:
  - success marks recipient `SENT` with provider message ID/attempt metadata;
  - failure marks recipient `FAILED` with safe failure code/message; campaign status becomes `COMPLETED_WITH_FAILURES` when no pending/sending remain and failures exist;
  - zero-recipient campaigns become `COMPLETED` immediately.
- Admin retry requeues only `FAILED` recipients to `PENDING`, resets attempts and claim fields while preserving last failure audit, leaves `SENT` recipients untouched, immediately processes them, and reconciles final campaign status (`COMPLETED` when all succeed).
- Provider idempotency key format `waitlist-campaign-${campaignId}-${recipientId}` remains stable across retries; concurrent claims prevent duplicate sends.
- No real Resend/email calls were made during Phase 24 verification; all senders were mocked/fake and DB tests used injected fake senders.

### Operational tracking

- Existing manual/authenticated operational refresh endpoints remain; background operational polling worker startup was removed.
- Pre-confirm Shiprocket polling candidate mapping and its test were retired; normal status eligibility rules remain covered by existing tests.

---

## 6. Database Changes

- Added one additive migration:
  - `backend/prisma/migrations/20261230120000_add_waitlist_runtime_setting_keys/migration.sql`
  - Adds enum values `WAITLIST_REGISTRATION_ENABLED` and `WAITLIST_CONFIRMATION_EMAIL_ENABLED` to `PlatformRuntimeSettingKey` using `ADD VALUE IF NOT EXISTS`.
- Updated `backend/prisma/schema.prisma` enum with the two new keys; ran `npx prisma generate`.
- No legacy tables/fields/columns/enums were deleted; no destructive migration was created.
- Existing `PlatformRuntimeSetting` table and existing runtime-settings repository/audit mechanism reused; no new table was introduced.
- Fresh disposable PostgreSQL migration replay (Docker `postgres:16-alpine`, isolated container, no existing/local DB touched):
  - `prisma migrate deploy` applied all **38** migrations successfully.
  - Enum values confirmed include existing three plus `WAITLIST_REGISTRATION_ENABLED` and `WAITLIST_CONFIRMATION_EMAIL_ENABLED`.
- Existing local PostgreSQL database was **not** migrated/modified; deploying this migration to an existing environment remains a separate deployment step.

### CI workflow consistency

- Updated `backend/.github/workflows/ci.yml`:
  - Migration manifest/checksum list now includes all **38** migrations (including SHA-256 `862f48a5...` for the new migration) and count checks updated 37 -> 38.
  - Disposable DB job now uses database name `doot_pg_concurrency_test` (matching the existing disposable-test guard helper) so DB-gated tests actually run instead of skipping.
  - DB-gated waitlist test step now runs `tests/waitlist.phase24.postgres.integration.test.ts` instead of deleted obsolete worker/rollout DB test files.
  - Workflow YAML parsed successfully locally.
- CI workflow was not executed remotely (no commit/push authorized).

---

## 7. Tests and Verification Results

All test commands ran with sanitized DB/test env and `WAITLIST_LAUNCH_ENABLED=false`; no real Resend requests or emails were sent.

### Backend

- `vitest run` (full unit suite): **270 passed files | 7 skipped files (277 total)**; **1832 passed tests | 32 skipped tests (1864 total)**.
- New/updated Phase 24 focused tests:
  - `tests/waitlist.operational-settings.test.ts` — defaults, persisted toggles, versions, audit, stale-version rejection.
  - `tests/waitlist.operational-toggle-registration.test.ts` — closed registration `410`, email-disabled `REGISTERED`/`NOT_SENT` no-send with persisted admin-disabled failure state, open/email-enabled path.
  - `tests/waitlist.campaign.immediate.test.ts` — immediate admin-triggered campaign send, no duplicate on repeated start, failure persistence, admin retry.
  - `tests/waitlist.admin-retry-direct.test.ts` — admin retry allowed for admin-disabled failed email, direct delivery invocation and refreshed result, ambiguous/non-failed blocked without delivery.
  - `tests/waitlist.admin.http.test.ts` — new auth/role coverage for settings GET/PATCH plus admin persistence/version/audit/validation assertions.
  - `tests/waitlist.phase24.postgres.integration.test.ts` — disposable PostgreSQL integration coverage for concurrent campaign start/immediate delivery, failure/retry, zero-recipient completion, settings persistence/stale conflict/audit, closed registration, and email-disabled registration + admin retry eligibility.
  - Updated Admin Panel `tests/waitlist.operational-controls.test.ts` — BFF GET/PATCH validation, strict body rejection, controls rendering without secrets.
  - Updated Customer Platform waitlist API/form tests for `REGISTERED` + `NOT_SENT`.
- New PostgreSQL integration test run on a fresh disposable Docker PostgreSQL container after `prisma migrate deploy`:
  - **1 file passed, 6 tests passed, 0 skipped**.
- `npx tsc -p tsconfig.json --noEmit`: **passed**.
- `npm run lint`: **passed** (0 errors; 43 pre-existing warnings).
- `npm run build`: **passed** (Prisma generate + tsc).
- `npx prisma validate`: **passed**.
- `npm audit`: **4 high, 3 moderate, 0 critical/low** (existing dependency audit gate; see blockers).
- Targeted prettier check on new/changed Phase 24 backend tests: **passed**.

### Admin Panel

- `npm test`: **58 passed files, 427 passed tests**.
- `npm run typecheck`: **passed**.
- `npm run typecheck:tests`: **passed**.
- `npm run lint`: **passed** (0 errors; 4 pre-existing warnings).
- `npm run build`: **passed**.
- Prettier check on touched/added Phase 24 Admin files: **passed**.

### Customer Platform

- `npm test`: **59 passed files, 270 passed tests**.
- `npm run typecheck`: **passed**.
- `npm run lint`: **passed**.
- `npm run build`: **passed**.

### Server lifecycle / no-worker evidence

- `tests/waitlist.phase21g.server-lifecycle.test.ts`: passes for both `SIGTERM` and `SIGINT`, verifying isolated Backend startup without confirmation/campaign worker startup logs and graceful shutdown.
- Source scan confirms no waitlist confirmation/campaign worker or operational-polling worker files/imports/startup remain; only `refundReconciliationScheduler` has a `setInterval` in `src/server.ts` (unrelated payment scheduler).
- Source scan confirms no references to retired worker/rollout/polling env keys in runtime source, tests, `.env.example`, or CI except negative assertions that worker startup does not occur.

---

## 8. Remaining Blockers / Not Done

1. **No commit/branch/push/deploy was performed** — all Phase 24 changes remain uncommitted working-tree edits plus the new migration/report/CI updates. Phase 23F3B candidate trees and release gates remain historical and uncommitted.
2. **Existing/local database migration not applied** — the additive enum migration must be deployed to any existing target database before admin settings persistence can use the new enum values there. Local PostgreSQL was intentionally not migrated.
3. **Production deployment configuration not modified** — no production secrets/env were changed. Production deployment must explicitly provide the retained env vars and set `WAITLIST_LAUNCH_ENABLED=true` if launching; admin runtime controls are then available after migration.
4. **Dependency audit gate still fails threshold** — `npm audit` reports 4 high and 3 moderate vulnerabilities; CI's `npm audit --audit-level=high` policy will fail until dependency remediation is performed/approved.
5. **Pre-existing Phase 23E hydration P1 remains unresolved** — `127.0.0.1:3000/waitlist` hydration/HMR issue was previously reproduced and was not fixed in Phase 24; launch readiness must still account for it.
6. **CI not executed remotely** — workflow updates were validated locally (YAML + migration manifest consistency + disposable DB test), but no GitHub Actions run occurred because no push was authorized.
7. **Live runtime/manual browser verification not performed** — Phase 24 verification is test/typecheck/lint/build/migration-replay based; no running server was restarted and no live Resend/browser E2E flow was executed.
8. **Retained legacy readiness fields/DB rollout fields** — legacy schema/fields/tables were preserved for data safety; Admin readiness still includes compatibility fields with static retired campaign worker status. No destructive cleanup was attempted.

---

## 9. Conclusion

Phase 24 simplified the waitlist architecture as requested: confirmation emails are delivered directly after registration commit, campaign sends run immediately from authenticated admin start/retry actions, operational polling worker startup is removed, admin registration/email controls are persisted and enforced through authenticated Backend APIs with Admin UI/BFF support, retired worker/rollout env vars and code are removed, migration/CI/test updates are in place, and all executed verification passed. Release remains gated by the items listed above.
