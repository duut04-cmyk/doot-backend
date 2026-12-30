# Phase 27 — Release Candidate Manifest

**Date:** 2026-12-30  
**Status:** **DIRTY WORKTREE CANDIDATE — NOT A COMMITTED RELEASE CANDIDATE**

> No commits, branches, tags, pushes, or deployments were created. The exact HEAD SHAs below are the unchanged repository heads; they do **not** contain the Phase 23–27 waitlist work. The candidate state exists only as the preserved working-tree changes listed below and cannot be reproduced from a clean clone/HEAD until owner-approved commits are created.

## Repository identity

| Repository          | Branch                                | Exact HEAD SHA                             | Working tree            | Default status entries | Untracked (-uall) |
| ------------------- | ------------------------------------- | ------------------------------------------ | ----------------------- | ---------------------: | ----------------: |
| `backend`           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | **DIRTY / uncommitted** |                    348 |               244 |
| `customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | **DIRTY / uncommitted** |                    121 |                67 |
| `admin-panel`       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | **DIRTY / uncommitted** |                     98 |               150 |

- Remotes: `backend` origin `git@github.com:duut04-cmyk/doot-backend.git`; `customer-platform` origin `git@github-dutt:duut04-cmyk/customer-platform.git`; `admin-panel` origin `git@github.com:duut04-cmyk/duut-admin-panel.git`.
- Pre-existing user changes preserved; no reset/clean/stash/discard performed.

## Phase 26/27 required changes not yet committed (by repository)

### `backend`

- `package.json`
- `package-lock.json`
- `src/config/cors.config.ts`
- `src/config/env.ts`
- `src/modules/waitlist/waitlist.confirmation-email.failures.ts`
- `src/modules/waitlist/waitlist.confirmation-email.policy.ts`
- `src/modules/waitlist/waitlist.admin.repository.ts`
- `src/modules/waitlist/waitlist.admin.service.ts`
- `src/modules/waitlist/waitlist.admin.controller.ts`
- `src/modules/waitlist/waitlist.admin.routes.ts`
- `src/core/errors/error-codes.ts`
- `src/modules/waitlist/waitlist.readiness.ts`
- `src/app.ts`
- `tests/env.production-safety.test.ts`
- `tests/env.waitlist-launch.test.ts`
- `tests/cashfree-production-config.test.ts`
- `tests/helpers/in-memory-waitlist-admin-repository.ts`
- `tests/waitlist.crash-recovery.test.ts`
- `tests/waitlist.phase24.postgres.integration.test.ts`
- `tests/waitlist.admin.http.test.ts`
- `tests/readyEndpoint.test.ts`
- `tests/rate-limit.redis-and-proxy.test.ts`
- `README.md`
- `docs/ci.md`
- `docs/phase26-release-readiness-baseline.md`
- `docs/phase26-production-readiness-and-release-gate-audit-report.md`
- `docs/phase27-production-operations-and-release-runbook.md`
- `docs/phase27-release-candidate-manifest.md`
- `docs/phase27-release-blocker-remediation-and-production-readiness-report.md`

### `customer-platform`

- `next.config.ts`
- `src/lib/security/security-headers.test.ts`
- `src/waitlist/components/WaitlistNextSteps.tsx`
- `src/waitlist/components/WaitlistNextSteps.test.ts`
- `src/api/waitlist/waitlist.api.test.ts`
- `.github/workflows/ci.yml`

### `admin-panel`

- `src/data/waitlistTypes.ts`
- `src/lib/bff/waitlist.ts`
- `src/lib/bff/waitlistResponseValidation.ts`
- `src/lib/bff/waitlistHandlers.ts`
- `src/app/api/waitlist/[id]/recover-confirmation-email/route.ts`
- `src/waitlist/api.ts`
- `src/waitlist/waitlistLoad.ts`
- `src/waitlist/waitlistStatus.ts`
- `src/waitlist/detail/index.tsx`
- `src/waitlist/components/WaitlistRegistrationDetailCard.tsx`
- `src/waitlist/components/RecoverConfirmationEmailModal.tsx`
- `tests/waitlist.recovery.test.ts`
- `tests/waitlist.routes.test.ts`
- `tests/waitlist.bff.test.ts`
- `tests/waitlist.detail-rendering.test.ts`
- `tests/waitlist.delete-ui.test.ts`
- `tests/waitlist.reliability.test.ts`
- `tests/waitlist.reconciliation-panel.test.ts`
- `tests/waitlist.response-validation.test.ts`
- `.github/workflows/ci.yml`

- Also includes inherited pre-existing uncommitted Phase 23/24/25 waitlist source, tests, migrations, and docs in the working trees (not enumerated exhaustively here; see Git status and Phase 23F3A manifest). All required files are present in the worktrees but not all are tracked/staged consistently; e.g. Backend index contains staged migration deletions and workflows are untracked/staged-deleted.

## Required environment variable names (no values)

- **Backend deployment:** `NODE_ENV`, `PORT`, `TRUST_PROXY_HOPS`, `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN_DAYS`, password-reset/OTP lifetime variables, `PROVIDER_CREDENTIALS_ENCRYPTION_KEY`, `RESEND_API_KEY`, `EMAIL_FROM` **or** `RESEND_FROM_EMAIL`, `FRONTEND_URL`, `ADMIN_FRONTEND_URL`, `WAITLIST_LAUNCH_ENABLED`, optional `WAITLIST_RESEND_WEBHOOK_ENABLED`, `RESEND_WEBHOOK_SECRET`, `REDIS_URL`; payment `PAYMENT_GATEWAY`, `CASHFREE_ENABLED`, `CASHFREE_ENVIRONMENT`, `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_API_VERSION`, `CASHFREE_RETURN_URL`, `CASHFREE_NOTIFY_URL`, `CASHFREE_WEBHOOK_ENABLED`; SMS `SMS_PROVIDER`, `MSG91_ENABLED`, `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_*_OTP_TEMPLATE_ID`, `MSG91_API_BASE_URL`, or `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_FROM_NUMBER`; conditional provider/Google/R2/Shiprocket variables. No retired worker/rollout/operational-polling variables.
- **Customer Platform:** `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_CASHFREE_CHECKOUT_ENABLED`, `NEXT_PUBLIC_CASHFREE_CHECKOUT_MODE`, `NEXT_PUBLIC_DELIVERY_POLL_MS`, `NEXT_PUBLIC_DEV_SIMULATE_DELIVERY`, `NEXT_PUBLIC_DEV_MOCK_ORCHESTRATION`, server-only `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` (if uploads enabled).
- **Admin Panel:** `BACKEND_API_URL`, optional `BACKEND_REQUEST_TIMEOUT_MS`.
- Local env-file hashes unchanged: `backend/.env` `8ab46b819879c12d8f9f660d2c07dbf360aeb5b784e1e31d570299c9dd09419e`; `customer-platform/.env.local` `5241e43e98c392378b0faf38f6e4f0aab2d06a8f4672beb9ab5ee76dc09753f4`; `admin-panel/.env.local` `bc0c033853623d6842e84ded30279a9fef8e93f727fa5a6c6ee77a582aa67e86`.

## Migration manifest (38 migrations, PostgreSQL)

Fresh disposable replay: **38/38 applied, 38/38 checksums match, 0 unfinished/rolled back**; 73 public tables; enum keys include both Phase 24 runtime-setting keys. `prisma migrate diff` still reports two historic index-name truncation differences on `WaitlistConfirmationReconciliationEvent` (owner/DB decision pending; not caused by Phase 24 migration).

| Migration directory                                              | SHA-256                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| `20260914043255_init_auth`                                       | `4f1da7185ab3763b0210cfa0c18d1cdeec13476f3091f2316d7ea15c75f62fc2` |
| `20260914113000_add_user_roles`                                  | `ef2a70a33b05e9fd62e34476237af8355b572e48e73f3dd8a5b37de4a284ef24` |
| `20260914120000_add_delivery_foundation`                         | `38ad217d06aeaf1951ffdfc31fd0e532c9cb72e815cd6cddae07c5b8d70f907d` |
| `20260914140000_add_provider_registry`                           | `12d91a5ec5bd9962a5340d5dae26c28624e87aab0264bad310eea83c32719d04` |
| `20260914160000_add_provider_webhook_events`                     | `1d9e572fac394b12b3926bdf210b4eff5a287ac5a03006bdf27b8c13f7179282` |
| `20260914190000_add_orchestration_models`                        | `ba29e69b8e8598a9468d6ac1cfb1a1b58ead3fbbf870162ca3d61b718babe4e6` |
| `20260914200000_add_provider_booking`                            | `e0517373b3458a51708ed05a5d88df0d214ac33bba35c207106886e072be2d94` |
| `20260914210000_add_operational_lifecycle`                       | `e075e63081cc5c1632c7133635ce816252122fb207cdf85638f8b0f12099e45c` |
| `20260915090000_add_rating_feedback`                             | `87085bb3ce97040dc218c6e99528ce60b61c084ccf0d9a73a4023fa796486bf7` |
| `20260915103000_password_reset_otp`                              | `d678cc983a3745aedf44ff2d21775e8e70f751846e39ee055c880f3e706173f4` |
| `20260915120000_split_phone_fields`                              | `f0d000ac4dd81420a7e8b5fd0396dbf4071460b6cf7e7615d07717f0a32727c6` |
| `20260915130000_add_cancellation_policy_snapshot`                | `388061fa47472fb96bffc150522f0b1db56357a9abc96f4ee3d91ef62decdd0f` |
| `20260915150000_add_delivery_location_coordinates`               | `4652a6f3c518a7e3ed5ba45432662561ccb3698a84b4391b0442f217a3ee458c` |
| `20260928120000_add_payment_domain`                              | `772d692c04fc41043c85e21d7470f539acc6aa263ff148ee5312d8fe2dc33f99` |
| `20260928180000_payment_cashfree_phase2a`                        | `d09585138826160562790c690f5052da0bca399b39df2902a596403dbe410490` |
| `20261010120000_delivery_rating_experience_dimensions`           | `b947d91ad377eb300b997b41a0c38f4eef3eb4b5054babb836a7bf6b2cf10250` |
| `20261024143000_add_platform_runtime_settings`                   | `a95df087c15f0413ac188ff2187d2e43b7f41cdf3cdf0626396fe4e345aa9e8f` |
| `20261024150000_add_platform_service_fee_runtime_setting`        | `ca60dbe52cffb7855ed16561a447ff6d3ff5885fe4b20edb27259d94d8df7baa` |
| `20261030120000_add_provider_auth_token`                         | `02b3a3487a532d6a8cdc82fe9b38f8eca816ac8ac9dd5eb1b49505e42cc3927b` |
| `20261031060303_add_provider_accounting`                         | `3c2638ee91f2b7b437a835a073e14aa4b5a66c251761bf30a4e1f61eb08350b8` |
| `20261114120000_provider_api_audit_observability`                | `0ae6f5baa1c448a65ffb2b6b338449367e401281de85863cd2f09e1bfa398804` |
| `20261114140000_provider_api_call_webhook_ingress`               | `be9a3df1dba8fae020f15a974def97ea05f6aa18631e8b6c6cc75715db0b25c3` |
| `20261115140000_orchestration_controlled_first_live_marker`      | `b86ed1d7322169b16b975fb54b57162017d8b6bccb6b610e53429257fa52b8b1` |
| `20261121120000_operator_finance_test_flags`                     | `fcaccb8ec0a2157d6d31546e09b18344282d21ea90142771425ce9f4d8a394af` |
| `20261122120000_provider_cost_absorption`                        | `f5a49d4bf5000f40aa1f72ba11b928577723f46df9a4d2ef756fa14180f84ae9` |
| `20261123120000_refund_reconciliation_audit`                     | `6c071394d5723fe2352c0c0d504e332ec5772776b95e5aa3fe03a4d6593d8cb8` |
| `20261124120000_refresh_token_rotation`                          | `48ec93b93ab7950df3821ebd9956591fdafa3ce098f5f9c7492312bf157860ea` |
| `20261125120000_operational_polling_claim`                       | `aca9a93f9b42ccc1fe8ac5e4bea20699e78903884342b4d274f77f7727443d7e` |
| `20261126120000_refund_reconciliation_scheduler`                 | `4b36b5858d95766a25aa3c7755ef6496fc64687c175d95bc215627388900df98` |
| `20261127120000_cancellation_active_unique`                      | `eeafe98284110aa9c2e926d5d6c8cb5220cc7a89c87edb533cc8103ba9c6ff0a` |
| `20261215120000_refresh_session_coordination`                    | `3e42e3f19b5cb2a69c0a0ea00a82825977a5699fa68bd0b7b9d2e97812c84af5` |
| `20261216120000_add_waitlist_launch_2027`                        | `573cf8dfa0dd3e101af633cc5bfbea01104fd3c43a034b4e95fa68cd955441a2` |
| `20261216130000_add_waitlist_confirmation_provider_message_id`   | `0fcbe16a5e2e755a3049ee843a876576d575665316178d34ca92a85637514f98` |
| `20261216140000_add_waitlist_confirmation_claim_token`           | `ddd5f11e9ead4e09d58f7ee00fdfe1efaac23d05302ecc3319523aaa83579c83` |
| `20261216150000_add_launch_campaign_content`                     | `ffd9c30a14d68905c0398ccaac04eade9344db99fa331e2f7ea9971daede71d2` |
| `20261225190000_phase19kc_confirmation_worker_activation_safety` | `b9bca0d4b228cf029e3dafcd3df3180130f394da735f2fa7c2d475957b74016c` |
| `20261228120000_phase20b_automatic_rollout_and_canonical_email`  | `31fe7f98cb369569b3b139de6b54e6d700fc3f25ddf1da57c5d7351836512f9f` |
| `20261230120000_add_waitlist_runtime_setting_keys`               | `862f48a58506aa64407acd0f6a27578f8dec75ece46289c5a59a2c9ff28d556a` |

## Build and test status (Phase 27 executed evidence)

| Check                                                                          | Result                                                                                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Backend unit suite                                                             | **272 files passed / 7 skipped (279); 1860 tests passed / 34 skipped (1894)**          |
| Backend fresh disposable PG replay                                             | **38/38 migrations, checksums match, 0 failures**                                      |
| Backend DB integration suite (`waitlist.phase24.postgres.integration.test.ts`) | **8/8 tests passed, 0 skipped**                                                        |
| Backend typecheck / lint / build / Prisma validate                             | **Passed** (lint 0 errors, 43 pre-existing warnings)                                   |
| Backend dependency audit (all + `--omit=dev`)                                  | **0 vulnerabilities**                                                                  |
| Backend Prettier changed files                                                 | **Passed**                                                                             |
| Customer Platform tests                                                        | **59 files / 271 tests passed**                                                        |
| Customer Platform explicit waitlist tests                                      | **10 files / 68 tests passed, 0 skipped**                                              |
| Customer Platform typecheck / lint / production build / Prettier / audit       | **Passed / 0 vulnerabilities**                                                         |
| Customer Platform hydration                                                    | **Dev localhost+127.0.0.1 and production server 127.0.0.1 hydrated, 0 console errors** |
| Admin Panel tests                                                              | **59 files / 433 tests passed**                                                        |
| Admin Panel explicit waitlist tests                                            | **15 files / 166 tests passed, 0 skipped**                                             |
| Admin Panel typecheck + test typecheck / lint / build / Prettier / audit       | **Passed / 0 vulnerabilities**                                                         |

## Required CI workflows

- `backend/.github/workflows/ci.yml`: migration manifest (38), unit/typecheck/lint/build/tests + pinned Customer/Admin sibling checkouts, fresh PostgreSQL migration replay + Phase 24/27 integration test, dependency audit. Requires `ADMIN_PANEL_REPO_TOKEN`, `CUSTOMER_PLATFORM_REPO_TOKEN`, and `WAITLIST_ADMIN_PANEL_SHA`/`WAITLIST_CUSTOMER_PLATFORM_SHA` (or dispatch inputs).
- `customer-platform/.github/workflows/ci.yml`: Prettier explicit list, ESLint, production build, typecheck, full tests, explicit waitlist contract tests with skip check. Production-like HTTPS placeholder build env in Phase 27.
- `admin-panel/.github/workflows/ci.yml`: ESLint, build, typecheck, test typecheck, full tests, Prettier test/config check, explicit waitlist admin/status tests including recovery UI/contracts with skip check.
- **Remote execution evidence:** NOT AVAILABLE. `gh` is not installed; no commit/push/PR was authorized; workflows are not committed to release SHAs. No remote CI pass is claimed.

## Reproducibility assessment

- A clean reproducible release candidate **does not exist**: HEAD in all repositories predates the waitlist work; working trees are heavily dirty with staged/unstaged/untracked changes and index inconsistencies; workflows and docs are untracked/deleted in index; no immutable release SHAs/tags or artifact checksums exist.
- The _current worktree_ state is locally reproducible only by preserving all dirty/untracked files, applying the documented safe overrides/config changes, using Node 22.23.5, and supplying non-secret placeholder test env values (never production secrets). Backend/Customer/Admin builds/tests were run on this worktree and passed; dependency audit is clean.
- After owner-approved commits, reproducibility requires clean `npm ci` from committed lockfiles, exact migration checksums, environment names supplied per checklist, and remote CI green on exact SHAs.

## Remaining owner decisions

- Approve creation of clean release commits/branches/tags and publication process for all three repos, resolving index/workflow/migration tracking inconsistencies without discarding user work.
- Configure GitHub secrets/variables for pinned sibling checkouts and run all three workflows on exact release SHAs.
- Verify production hosting/providers/domains/TLS/DNS, secret-manager values, backup/PITR/restore rehearsal, production DB preflight and migration window.
- Verify production Resend sender domain/SPF/DKIM/DMARC/API-key permissions/dashboard reconciliation access; decide webhook/delivery tracking activation.
- Decide Cashfree/SMS launch scope; if waitlist-only, approve scoped production configuration change (current `NODE_ENV=production` validation requires production Cashfree + non-mock SMS).
- Configure and test external monitoring/alerting/on-call/log retention and incident/rollback procedures; decide Redis/proxy topology for multi-instance rate limiting.
- Accept or remediate remaining P1/P2 product/security items: SENDING recovery operator policy (now implemented Admin recovery workflow; owner must approve/operate), timeout alignment, CSP unsafe-inline, Customer sessionStorage refresh token, duplicate disclosure, client-clock visibility, static policy fallback, public readiness restriction/caching, historical index-name drift.
- Approve staging validation/smoke plan and explicit production deployment/launch (`WAITLIST_LAUNCH_ENABLED=true` and public traffic).
