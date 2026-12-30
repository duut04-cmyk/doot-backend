# Phase 23F3B — Approved Waitlist Release Remediation and Candidate Build Report

**Date:** 2026-12-29  
**Scope:** Owner-approved (OD-1 through OD-9) source/CI remediation, disposable PostgreSQL replay and negative rehearsals, regression/build checks, and temporary-index candidate tree construction for the Doot 2027 waitlist release.  
**Repositories:** `/home/codedrill/dutt/backend`, `/home/codedrill/dutt/customer-platform`, `/home/codedrill/dutt/admin-panel`  
**Boundary:** No branch, commit, push, pull request, deployment, existing-database migration, real email/Resend contact, worker enablement, production secret/domain change, `.env` modification, or active Git index modification was performed.

**Final verdict:** **RELEASE CANDIDATE BUILT — RELEASE GATES STILL BLOCKED**

> **Qualification:** Candidate tree objects were built for all three repositories and the Backend candidate compiles/builds and passes 34 targeted waitlist unit test files (414 tests); the fresh disposable PostgreSQL replay applied all 37 migrations with exact checksum match, and both #35/#37 negative rehearsals failed safely as designed. However, mandatory release gates remain unresolved: the Customer and Admin candidate trees cannot build/typecheck with only the approved 25/73 companion files because required supporting files are outside those allowlists; the Backend full suite and DB-gated waitlist tests are not green; `prisma migrate diff` reports two index-name drift differences; Backend security audit has 4 high/3 moderate findings; CI workflows have not run remotely on immutable SHAs; and the Phase 23E `127.0.0.1` hydration/HMR P1 issue remains unremediated. The waitlist is **not live or deployed**.

---

## 1. Preflight baseline and preservation

### 1.1 Repository state revalidated before changes

| Repository                                        | Branch                                | `HEAD`                                     | Status default / `-uall`                       | Staged / unstaged / untracked | Remotes verified                                                        |
| ------------------------------------------------- | ------------------------------------- | ------------------------------------------ | ---------------------------------------------- | ----------------------------: | ----------------------------------------------------------------------- |
| Backend `/home/codedrill/dutt/backend`            | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `353 / 398` (after Phase 23F3A report existed) |              `68 / 109 / 254` | `origin` fetch+push `git@github.com:duut04-cmyk/doot-backend.git`       |
| Customer `/home/codedrill/dutt/customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | `120 / 145`                                    |                `51 / 62 / 67` | `origin` fetch+push `git@github-dutt:duut04-cmyk/customer-platform.git` |
| Admin `/home/codedrill/dutt/admin-panel`          | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | `97 / 210`                                     |               `49 / 56 / 144` | `origin` fetch+push `git@github.com:duut04-cmyk/duut-admin-panel.git`   |

Baseline matched Phase 23F3A apart from the expected extra untracked Phase 23F3A report row in Backend. Linked worktrees were unchanged: Backend main + `backend-waitlist-integration-2027` + `backend-waitlist-launch-2027`; Customer main + `customer-platform-waitlist-launch-2027`; Admin main + `admin-panel-waitlist-launch-2027`.

### 1.2 Backups, hashes, and disk

- **Backup directory (outside repo, mode 700, not overwritten):** `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z`
- Backed up original Backend `.git/index` (and second copy), staged/unstaged binary patches, original status list, evidence file hashes, migration hashes, workflow hashes, source hashes, and env file hashes (no env contents printed).
- **Original Backend index:** SHA-256 `4f778b557049b50fd8f80fd182e28ffb6c46aaa6f8c546ea1456fa2546291947`; backup copies matched before and after all candidate/temp-index operations.
- **Original index hashes also recorded for companion repos:** Customer `7a046b690aa81f59ed9a604f82dddabc36b84f29212504c32cad532d5044269e`; Admin `a9e84c00c376953e845e644259bdc7d8adbb4b38b4f55184b2d7c5f569b363bf`. Both unchanged after temp-index tree construction.
- **`.env` SHA-256 records (contents never printed):**
  - Backend `.env`: `e1c3f1059d7e39050366413bf07db0917f4ad1e18a45630d0a12212f27c3c27d`
  - Customer `.env.local`: `5241e43e98c392378b0faf38f6e4f0aab2d06a8f4672beb9ab5ee76dc09753f4`
  - Admin `.env.local`: `bc0c033853623d6842e84ded30279a9fef8e93f727fa5a6c6ee77a582aa67e86`
  - All three hashes remained identical after Phase 23F3B.
- **Migration hashes:** all 37 before/after hashes verified identical; 37/37 matched Phase 23F3A manifest. `migrations-before.sha256` stored in backup; no migration SQL edited.
- **Disk availability:** ~11G free at preflight; after candidate dependency copies, ~8.5G free; sufficient for ephemeral PostgreSQL containers and builds. `postgres:16-alpine` image was already local; no image pull performed.
- **Worktrees/processes:** no linked worktree, running app process (Backend :5001, Customer :3000, Admin :3001, local PostgreSQL :5432), or existing database was stopped/changed.

---

## 2. Files changed in each repository

Only the approved CI workflow files were edited in the three active worktrees. No Backend/Customer/Admin application source, package, config, migration, or `.env` file was edited.

| Repository        | File changed               | Before SHA-256                                                     | After SHA-256                                                      | Nature                                                                                                   |
| ----------------- | -------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Backend           | `.github/workflows/ci.yml` | `ca4b1cb84b95a7ff4ec821cf54a5a4b939b9d3d6ad75efc4f4d11f0060b63178` | `8d26e32d2f3d0bfb76993a45042105d7965ead494c7e8a6f7f8810a612ef11ba` | Approved CI workflow remediation; remains untracked in active worktree/index                             |
| Customer Platform | `.github/workflows/ci.yml` | `b2e86ddbba9d303e28615443d328370de5b47e5743b491f86d8a1d079e5c75d0` | `9177b8dfc91c94bfbfa6c807d70e7962969553109cc49218c06793ae08fcd1cd` | Approved independent workflow; active index still has staged deletion and worktree replacement untracked |
| Admin Panel       | `.github/workflows/ci.yml` | `50ebd75e8b7a0ff9f04df4c86816e462819b8016846b2c3f4ffc9caf561a8604` | `f76ce8ae4c7b5d8cd9c3d332f0e1e66deaf47cda3d74daa12af618264382ed13` | Approved independent workflow; active index still has staged deletion and worktree replacement untracked |

All other Backend worktree source/test files that were before-check hashed remain unchanged (`sha256sum -c` passed). No active worktree file was deleted or renamed. Build outputs from worktree checks are ignored by Git; status counts remained `353/398` Backend, `120/145` Customer, `97/210` Admin after Phase 23F3B work (before adding this report).

**Backend candidate allowlist expansion under OD-2:** The approved 134 `REQUIRED_RELEASE` entries (96 non-migration + 37 migrations + lock), **25 of 26 shared/mixed `OWNER_DECISION_REQUIRED` entries**, and **75 transitive dependency-closure files** were staged into the temporary candidate index. The one optional owner entry `scripts/preview-waitlist-confirmation-email.ts` was excluded as nonessential. The 75 closure additions were previously `NOT_REQUIRED_RELEASE` but are direct/transitive imports required by the whole-file shared integration selected in OD-2 (admin-finance, booking/provider-cost, payment/refund scheduler, provider/Shiprocket, operations/tracking, and one in-memory payment helper). They are not an automatic broad staging: every addition came from recursive relative-import analysis from the approved shared files. `.env` and all unrelated docs/reports/scripts remain excluded. Details are in `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z/candidate-work/backend-closure-additions.txt` and `backend-allowlist.txt`.

Candidate tree diff counts vs `HEAD`:

| Repository        | Candidate tree rows/diff summary                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend           | 234 allowlist entries; 207 paths differ from `HEAD` (the other 27 are unchanged baseline migrations + lock); 0 deletions; 0 paths outside allowlist; 0 `.env` secret files |
| Customer Platform | 26 diff paths = approved 25 companion files + corrected workflow; 0 deletions; 0 other paths                                                                               |
| Admin Panel       | 74 diff paths = approved 73 companion files + corrected workflow; 0 deletions; 0 other paths                                                                               |

---

## 3. Exact migration manifest and hash verification

All 37 authoritative migration directories were included in the Backend candidate tree in sorted order, byte-identical to the Phase 23F3A manifest and to the before-backup hashes. `prisma/migrations/migration_lock.toml` (`provider = "postgresql"`) was included. No migration SQL was modified, renamed, recreated, or omitted.

- **Candidate migration count:** 37
- **Previously staged-deleted six migrations present in candidate and identical to `HEAD`:** all 6 verified (`20261123120000_refund_reconciliation_audit`, `20261124120000_refresh_token_rotation`, `20261125120000_operational_polling_claim`, `20261126120000_refund_reconciliation_scheduler`, `20261127120000_cancellation_active_unique`, `20261215120000_refresh_session_coordination`).
- **Candidate deletion entries:** 0. The 18 stale staged deletions are not reproduced; the 6 migration paths and 12 nonmigration paths remain present from `HEAD`.
- **Migration manifest SHA-256 digest:** `33a80c86280e67d3abb5fca0342332736ab22667673e146531e968426732f51b` (digest of sorted `migration-manifest.sha256`; also recorded in candidate manifest). Manifest file path: `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z/candidate-work/migration-manifest.sha256`.
- **All 37 hashes (SHA-256, unchanged from Phase 23F3A):**

```
20260914043255_init_auth  4f1da7185ab3763b0210cfa0c18d1cdeec13476f3091f2316d7ea15c75f62fc2
20260914113000_add_user_roles  ef2a70a33b05e9fd62e34476237af8355b572e48e73f3dd8a5b37de4a284ef24
20260914120000_add_delivery_foundation  38ad217d06aeaf1951ffdfc31fd0e532c9cb72e815cd6cddae07c5b8d70f907d
20260914140000_add_provider_registry  12d91a5ec5bd9962a5340d5dae26c28624e87aab0264bad310eea83c32719d04
20260914160000_add_provider_webhook_events  1d9e572fac394b12b3926bdf210b4eff5a287ac5a03006bdf27b8c13f7179282
20260914190000_add_orchestration_models  ba29e69b8e8598a9468d6ac1cfb1a1b58ead3fbbf870162ca3d61b718babe4e6
20260914200000_add_provider_booking  e0517373b3458a51708ed05a5d88df0d214ac33bba35c207106886e072be2d94
20260914210000_add_operational_lifecycle  e075e63081cc5c1632c7133635ce816252122fb207cdf85638f8b0f12099e45c
20260915090000_add_rating_feedback  87085bb3ce97040dc218c6e99528ce60b61c084ccf0d9a73a4023fa796486bf7
20260915103000_password_reset_otp  d678cc983a3745aedf44ff2d21775e8e70f751846e39ee055c880f3e706173f4
20260915120000_split_phone_fields  f0d000ac4dd81420a7e8b5fd0396dbf4071460b6cf7e7615d07717f0a32727c6
20260915130000_add_cancellation_policy_snapshot  388061fa47472fb96bffc150522f0b1db56357a9abc96f4ee3d91ef62decdd0f
20260915150000_add_delivery_location_coordinates  4652a6f3c518a7e3ed5ba45432662561ccb3698a84b4391b0442f217a3ee458c
20260928120000_add_payment_domain  772d692c04fc41043c85e21d7470f539acc6aa263ff148ee5312d8fe2dc33f99
20260928180000_payment_cashfree_phase2a  d09585138826160562790c690f5052da0bca399b39df2902a596403dbe410490
20261010120000_delivery_rating_experience_dimensions  b947d91ad377eb300b997b41a0c38f4eef3eb4b5054babb836a7bf6b2cf10250
20261024143000_add_platform_runtime_settings  a95df087c15f0413ac188ff2187d2e43b7f41cdf3cdf0626396fe4e345aa9e8f
20261024150000_add_platform_service_fee_runtime_setting  ca60dbe52cffb7855ed16561a447ff6d3ff5885fe4b20edb27259d94d8df7baa
20261030120000_add_provider_auth_token  02b3a3487a532d6a8cdc82fe9b38f8eca816ac8ac9dd5eb1b49505e42cc3927b
20261031060303_add_provider_accounting  3c2638ee91f2b7b437a835a073e14aa4b5a66c251761bf30a4e1f61eb08350b8
20261114120000_provider_api_audit_observability  0ae6f5baa1c448a65ffb2b6b338449367e401281de85863cd2f09e1bfa398804
20261114140000_provider_api_call_webhook_ingress  be9a3df1dba8fae020f15a974def97ea05f6aa18631e8b6c6cc75715db0b25c3
20261115140000_orchestration_controlled_first_live_marker  b86ed1d7322169b16b975fb54b57162017d8b6bccb6b610e53429257fa52b8b1
20261121120000_operator_finance_test_flags  fcaccb8ec0a2157d6d31546e09b18344282d21ea90142771425ce9f4d8a394af
20261122120000_provider_cost_absorption  f5a49d4bf5000f40aa1f72ba11b928577723f46df9a4d2ef756fa14180f84ae9
20261123120000_refund_reconciliation_audit  6c071394d5723fe2352c0c0d504e332ec5772776b95e5aa3fe03a4d6593d8cb8
20261124120000_refresh_token_rotation  48ec93b93ab7950df3821ebd9956591fdafa3ce098f5f9c7492312bf157860ea
20261125120000_operational_polling_claim  aca9a93f9b42ccc1fe8ac5e4bea20699e78903884342b4d274f77f7727443d7e
20261126120000_refund_reconciliation_scheduler  4b36b5858d95766a25aa3c7755ef6496fc64687c175d95bc215627388900df98
20261127120000_cancellation_active_unique  eeafe98284110aa9c2e926d5d6c8cb5220cc7a89c87edb533cc8103ba9c6ff0a
20261215120000_refresh_session_coordination  3e42e3f19b5cb2a69c0a0ea00a82825977a5699fa68bd0b7b9d2e97812c84af5
20261216120000_add_waitlist_launch_2027  573cf8dfa0dd3e101af633cc5bfbea01104fd3c43a034b4e95fa68cd955441a2
20261216130000_add_waitlist_confirmation_provider_message_id  0fcbe16a5e2e755a3049ee843a876576d575665316178d34ca92a85637514f98
20261216140000_add_waitlist_confirmation_claim_token  ddd5f11e9ead4e09d58f7ee00fdfe1efaac23d05302ecc3319523aaa83579c83
20261216150000_add_launch_campaign_content  ffd9c30a14d68905c0398ccaac04eade9344db99fa331e2f7ea9971daede71d2
20261225190000_phase19kc_confirmation_worker_activation_safety  b9bca0d4b228cf029e3dafcd3df3180130f394da735f2fa7c2d475957b74016c
20261228120000_phase20b_automatic_rollout_and_canonical_email  31fe7f98cb369569b3b139de6b54e6d700fc3f25ddf1da57c5d7351836512f9f
```

- **Hash verification in candidate tree:** 37/37 candidate migration blobs equaled worktree blobs; before/after `sha256sum -c` all OK. No unresolved migration conflicts. No migration SQL was changed.
- **Schema/drift caveat:** `prisma migrate status` reported database up to date; however `prisma migrate diff --from-url <disposable-db> --to-schema-datamodel prisma/schema.prisma --exit-code` exited **2** and reported two renamed-index differences on `WaitlistConfirmationReconciliationEvent` (`actorUserId_createdAt_idx` vs truncated `actorUserId_created_idx`; `registrationId_createdAt_idx` vs truncated `registrationId_crea_idx`). These appear to be PostgreSQL identifier-length / Prisma generated-name mismatches from migration #36; migration SQL was not modified. Recorded as a remaining schema-drift gate issue.

---

## 4. CI workflow implementation

YAML validation passed for all three workflow files. All three use `permissions: contents: read`, concurrency, timeouts, and exact Node `22.23.5` pin matching the installed runtime.

### 4.1 Backend `.github/workflows/ci.yml`

Implemented approved design:

- Triggers: push on `release/waitlist-2027`, `workspace-waitlist-integration-2027`, `waitlist-integration-2027`; PRs to `release/waitlist-2027`; `workflow_dispatch` inputs `admin_panel_sha`, `customer_platform_sha`.
- `migration-manifest` job: static Python verification of 37 sorted/unique directories, exact expected SHA-256 values for every migration, SQL presence, and PostgreSQL lock provider.
- `unit` job: resolves pinned sibling SHAs from dispatch inputs or repository variables `vars.WAITLIST_ADMIN_PANEL_SHA` / `vars.WAITLIST_CUSTOMER_PLATFORM_SHA`; validates 40-hex SHA format (fails clearly if absent, never invents SHAs); checks out Backend plus pinned Admin Panel and Customer Platform into sibling dirs (replaces wrong `control-panel` checkout); requires `secrets.ADMIN_PANEL_REPO_TOKEN` and `secrets.CUSTOMER_PLATFORM_REPO_TOKEN` with `persist-credentials: false`; `npm ci` for all three; Prisma generate/validate with non-secret placeholders; typecheck/lint/build/full test; explicit cross-application policy test with skip rejection. Worker/email safety env flags all false; no Resend key/secret exposure.
- `postgres` job: ephemeral `postgres:16-alpine` service container with non-production credentials; `prisma migrate deploy`; metadata/checksum verification via inline Node/Prisma raw query; `prisma migrate status`; runs 10 waitlist PostgreSQL integration test files with `TEST_DATABASE_URL`/`TEST_DIRECT_URL` pointing only to service container; workers/email disabled.
- `audit` job: `npm audit --omit=dev --audit-level=high` and full `npm audit --audit-level=high`.

### 4.2 Customer Platform `.github/workflows/ci.yml`

- Triggers: push `release/waitlist-2027` / `waitlist-integration-2027`; PR release branch; `workflow_dispatch`.
- Self-contained checkout/install; Node `22.23.5`; Prettier check on approved waitlist release files (including `WaitlistNextSteps`); ESLint; production build; typecheck; full test suite; explicit 10-file waitlist API/form/policy/SSR/page contract suite with skip rejection.
- No cross-repo checkout/tokens; no secrets; no backend/Resend calls.

### 4.3 Admin Panel `.github/workflows/ci.yml`

- Triggers: push `release/waitlist-2027` / `waitlist-integration-2027`; PR release branch; `workflow_dispatch`.
- Self-contained checkout/install; Node `22.23.5`; ESLint; build; `typecheck`; `typecheck:tests`; full test suite; Prettier check; explicit all-14-file waitlist administration/status contract suite with skip rejection.

### 4.4 Coordinated release compatibility / candidate manifest

- No actual release commits/SHAs exist; no SHAs were invented. Backend workflow requires immutable 40-char sibling SHAs through workflow inputs or repository variables after separately approved commits.
- Candidate identities were recorded outside product source in `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z/candidate-release-manifest.json` (SHA-256 `61a6ced509f2a4e4c22e4b64c0453e74bf5888f74088fcc31df542289e60696f`), with `status: "uncommitted-candidate-trees"`, `releaseCommitShas: null`, base commits, candidate tree IDs, migration manifest digest, allowlist digest, workflow hashes, and instructions to replace `releaseCommitShas` with actual immutable SHAs and set `WAITLIST_ADMIN_PANEL_SHA`/`WAITLIST_CUSTOMER_PLATFORM_SHA` after owner-approved commits. No broad tokens or write permissions were introduced.

---

## 5. Disposable PostgreSQL replay evidence

### 5.1 Target isolation

- New disposable container `doot-waitlist-replay-20261229t120814z` from local `postgres:16-alpine` image on loopback `127.0.0.1:55439`, tmpfs data directory, dedicated ephemeral role/database `doot_waitlist_replay_20261229t120814z`, unique ephemeral password (not disclosed). Verified empty target before replay (`TABLES|0`, `PostgreSQL 16.13`, UTF8/UTC).
- Existing local PostgreSQL `:5432` / `doot_pg_concurrency_test`, existing containers, and remote databases were never used or modified.
- Disposable containers were removed after evidence capture (`docker rm -f` only for the two containers created in this phase; verified none remain).

### 5.2 Replay result — PASS

- Replayed exact candidate Backend tree via `./node_modules/.bin/prisma migrate deploy` from exported candidate tree (no `.env` in export; explicit disposable env, workers/email disabled).
- **37/37 migrations applied in order** (`All migrations have been successfully applied`, exit 0).
- Read-only verification: `_prisma_migrations` **37 total / 37 cleanly applied / 0 rolled back**; **37/37 checksums match worktree SQL**; 0 missing/extra.
- Schema objects: **73 public base tables** (72 application + `_prisma_migrations`), **64 enums**; waitlist tables present: `WaitlistRegistration`, `LaunchCampaign`, `LaunchCampaignRecipient`, `WaitlistConfirmationDeliveryEvent`, `WaitlistConfirmationReconciliationEvent`, `WaitlistConfirmationRolloutClaim`.
- `prisma migrate status`: `Database schema is up to date!`
- `prisma migrate diff` drift caveat documented in Section 3 (exit 2, two index-name differences only; not silently ignored).
- **Replay database untouched by negative rehearsals** (verified after rehearsals: 37 migration rows, 0 waitlist registrations, 0 launch campaigns). A separate database in the same disposable container was created for later DB-gated test attempts so the replay database remained intact.

---

## 6. Negative rehearsal evidence (#35 and #37)

A separate disposable container `doot-waitlist-negative-20261229t120903z` on loopback `55440` (tmpfs, unique role/password, then removed) hosted three fresh databases; base migrations applied in order via `psql --single-transaction -v ON_ERROR_STOP=1` from exported candidate SQL.

| Rehearsal                                            | Fixture / applied state                                                              | Attempt result                                                                                                                                   | Partial state check                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| **#35 `20261216150000_add_launch_campaign_content`** | Applied #1–#34; inserted synthetic User + one `LaunchCampaign` row                   | Exited **3** with `ERROR: column "body" of relation "LaunchCampaign" contains null values`                                                       | `body`/`subject` columns count **0**; LaunchCampaign row **1** intact; fail-safe no partial DDL |
| **#37 duplicate email**                              | Applied #1–#36; inserted two rows with `DupCase@Example.com` / `dupcase@example.com` | Exited **3** with `Phase 20B canonical email uniqueness check failed: 1 duplicate normalized email group(s) found` (redacted group ref)          | `confirmationEmailAutoRolloutEligible` column **0**, canonical index **0**, rows **2** intact   |
| **#37 noncanonical email**                           | Applied #1–#36; inserted `NonCanonical@Example.com`                                  | Exited **3** with `Phase 20B canonical email format check failed: 1 existing waitlist registration(s) are not stored as trimmed lowercase email` | new column **0**, canonical index **0**, row **1** intact                                       |

- All expected failures detected; no partial state mistaken for success; no destructive/unreviewed SQL simulation performed.
- Recovery expectation documented: stop and perform approved preflight/data remediation; for #35 if production `LaunchCampaign` rows exist, do not run #35 as-is; use owner-approved staged nullable/backfill/NOT NULL strategy on a later migration path without silently editing historical SQL. For #37, manually resolve duplicate/noncanonical data under approved policy before retrying; never auto-delete/merge.
- Original replay database verified untouched after rehearsals.

---

## 7. Tests, builds, typecheck, and audit results

### 7.1 Backend candidate tree (`/tmp/opencode/phase23f3b-workspace-20261229T120801Z/backend`)

| Check                                                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run prisma:generate`                                  | **PASS**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run prisma:validate`                                  | **PASS** (`schema.prisma is valid`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run typecheck`                                        | **PASS**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run lint`                                             | **PASS** (0 errors, 38 warnings)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run build`                                            | **PASS** (`prisma generate && tsc -p tsconfig.json`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Targeted waitlist unit/contract suite (34 files)           | **PASS — 34 files / 414 tests passed** (direct delivery, registration, duplicates, admin/auth, readiness, campaign, pricing, webhook security, resend client, env/CORS/copy/time etc.; no DB/email/Resend calls)                                                                                                                                                                                                                                                                                                                                                                   |
| Full `npm test` on candidate tree                          | **FAIL** — 16 failed files / 55 failed tests, 226 passed files / 1654 passed tests, 15 skipped files / 81 skipped tests. Failures include cross-application policy test missing Customer `src/home/launchState.ts`, and numerous unrelated suites affected by OD-2 closure source plus excluded updated tests / test setup clearing DB URL (`DATABASE_URL is required`), tracking/payment/booking/cancellation/shiprocket suites. This blocks CI unit gate.                                                                                                                        |
| Waitlist DB-gated suite (10 files) on fresh disposable DBs | **FAIL** — 9 failed files / 1 passed file; 8 failed tests / 7 passed / 44 skipped. Contract-style suites failed isolation checks because Docker tmpfs data dir is not a host directory matching `WAITLIST_CONTRACT_TEST_DATA_DIR` (5 files skipped/failed in beforeAll); `waitlist.registration.postgres.integration.test.ts` expects stale `QUEUED` confirmationEmail instead of direct-delivery outcome; campaign/confirmation/readiness concurrency tests had failures (claim count/FK cleanup/pending counts). These are release blockers requiring investigation/remediation. |
| Full audit (`npm audit`)                                   | **FAIL policy** — 4 high / 3 moderate / 0 critical; advisories `@prisma/config`, `deepmerge-ts`, `effect`, `prisma` (high), `glob`, `minimatch`, `swagger-jsdoc` (moderate); runtime audit same counts. No exception accepted in Phase 23F3B.                                                                                                                                                                                                                                                                                                                                      |
| Migration checksum/static validation                       | **PASS** (37/37 exact hashes; static schema/counts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Schema drift (`prisma migrate diff`)                       | **WARN/FAIL exit 2** — two index-name truncation differences noted in Section 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### 7.2 Customer Platform

- **Current worktree checks (full supporting source present):** lint **PASS**, typecheck **PASS**, production build **PASS** (waitlist route present), full test suite **PASS — 59 files / 270 tests**.
- **Candidate tree (approved 25 companion files + workflow only):** lint **PASS**; typecheck **FAIL** (6 errors: API client missing `credentials` option, missing `@/home/components/LaunchCountdown`, missing `@/home/launchState`, `ApiError.retryAfterSeconds` absent, `PublicPageShell` missing `showGuestActions`/`showAccountActions`); build **FAIL** (cannot resolve `@/home/launchState` etc.); tests **FAIL — 4 failed files / 5 failed tests, 40 passed files / 203 passed tests** (waitlist policy credentials expectation, rate-limit countdown timing etc.). Supporting shared Customer files are outside the approved 25-file allowlist, so candidate companion tree is not buildable as staged. Owner decision required to expand allowlist or remediate.
- **Hydration investigation (actual browser, read-only):** at `http://127.0.0.1:3000/waitlist` after 3s: `hydratedProps=false`, no `onSubmit` React prop, form inputs present, console shows repeated `WebSocket connection to ws://127.0.0.1:3000/_next/hmr ... ERR_INVALID_HTTP_RESPONSE`; network shows HMR WebSocket handshake failed. At `http://localhost:3000/waitlist`: `hydratedProps=true`, `hasOnSubmit=true`, HMR WebSocket completed, no console errors. SSR form at both hosts has no method/action and named `name`/`email` inputs; with failed hydration, native submission remains a query-leak/registration-loss risk (Phase 23E native Enter evidence retained; no form submission performed in Phase 23F3B to avoid accidental real registration/email). **Status: UNRESOLVED P1 RELEASE BLOCKER; not fixed.**

### 7.3 Admin Panel

- **Current worktree checks (full supporting source present):** lint **PASS** (0 errors, 4 warnings), production build **PASS**, typecheck **PASS**, `typecheck:tests` **PASS**, full test suite **PASS — 57 files / 424 tests**, Prettier check **PASS**.
- **Candidate tree (approved 73 companion files + workflow only):** lint **PASS** (same warnings), full test suite **PASS — 40 files / 239 tests**; build **FAIL** (`proxyBackendJsonPostWithHeaders` export missing because modified `src/lib/bff/proxyBackendJson.ts` is outside 73-file allowlist); typecheck **FAIL** (`allowImportingTsExtensions` errors because modified `tsconfig.json`/test config outside allowlist); `typecheck:tests` **FAIL** (`Missing script: typecheck:tests` because current `package.json`/`tsconfig.test.json`/`vitest.config.mts` outside allowlist). Candidate companion tree is not buildable/CI-ready as staged. Owner decision required to expand allowlist or remediate.

### 7.4 Other audits

- Customer Platform `npm audit` (omit-dev and full): **0 vulnerabilities** (0 critical/high/moderate).
- Admin Panel `npm audit` (omit-dev and full): **0 vulnerabilities**.
- Backend audit: **4 high / 3 moderate unresolved** (details above); audit gate fails according to implemented policy.

---

## 8. Temporary-index backup, integrity, and candidate tree identities

- **Backup directory:** `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z` (mode 700; original index, patches, status, migration/source/workflow/env hashes, evidence logs, candidate work dir, workspace copy).
- **Original Backend `.git/index`:** exists; SHA-256 before = after = `4f778b557049b50fd8f80fd182e28ffb6c46aaa6f8c546ea1456fa2546291947`; backup copy byte-identical.
- **Active index preservation all repos:** Backend Customer Admin index hashes before = after (listed Section 1.2); no active index was read-tree/added/reset; `GIT_INDEX_FILE` was always pointed to temp index paths outside repos. Temp index files remain outside repos in backup candidate-work.
- **Secret refusal:** candidate temp indexes rejected `.env` and env-like secret paths; `.env` absent from all candidate trees; `.env` hashes unchanged; no secret values printed.
- **Source/worktree preservation:** migration before/after `sha256sum -c` 37/37 OK; hashed Backend source files before/after unchanged; only three workflow files edited; no branch/ref/HEAD/worktree changes.
- **Candidate tree identities (temporary tree objects only; no commits, branches, refs, or pushes created):**

| Repository        | Candidate tree SHA                         | Notes                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend           | `6da860f2ccb04d5b4000570f9b875ce7be53ff21` | 798 tree files; 234 allowlist entries (134 required + 25 shared owner entries + 75 closure additions); 207 diff paths vs `HEAD`; 0 deletions; 0 `.env`; 37 migrations; 36 waitlist modules; 43 waitlist tests |
| Customer Platform | `77530b24f40129c14a7fc1925ea74d99ce192b07` | 366 tree files; 26 diff paths (25 approved companion + workflow); 0 deletions; build/typecheck fail due missing support files                                                                                 |
| Admin Panel       | `32b6b4f8283716f47783ef186e7f99700481d47f` | 482 tree files; 74 diff paths (73 approved companion + workflow); 0 deletions; build/typecheck fail due missing support files                                                                                 |

- **Candidate manifest:** `/tmp/opencode/phase23f3b-backend-release-20261229T120410Z/candidate-release-manifest.json` (SHA-256 `61a6ced509f2a4e4c22e4b64c0453e74bf5888f74088fcc31df542289e60696f`); `releaseCommitShas: null`, recorded base commits/tree IDs/workflow hashes/migration manifest digest/allowlist digest and supply procedure.
- **Tree diff checks:** Backend diff paths all within allowlist; all allowlist paths present in tree; no new docs/reports or `.env`; Customer/Admin diffs contain only approved companion paths + workflow and 0 deletions. **The approved 25/73 companion trees are structurally staged as approved but fail build gates due omitted supporting files; Backend candidate passes build/typecheck but fails full/DB test gates.**

---

## 9. Remaining release blockers

1. **P0 — Customer companion candidate incomplete:** approved 25-file allowlist omits supporting files needed by waitlist build/typecheck/tests/cross-app (`src/home/launchState.ts`, `src/home/components/LaunchCountdown.tsx`, modified `src/api/client.ts`, `src/api/errors.ts`, `src/common/components/PublicPageShell.tsx`, supporting shared header/footer/package config etc.). Candidate build/typecheck/tests fail. Requires owner approval to expand companion allowlist/remediate.
2. **P0 — Admin companion candidate incomplete:** approved 73-file allowlist omits supporting files/config needed by build/typecheck (`src/lib/bff/proxyBackendJson.ts` modified exports, `src/lib/backendClient.ts`/auth/session helpers, `tsconfig.test.json`, `vitest.config.mts`, package/tsconfig updates, etc.). Candidate build/typecheck/typecheck:tests fail. Requires owner approval to expand companion allowlist/remediate.
3. **P0 — Backend full CI/unit gate not green:** full candidate `npm test` 16 failed files / 55 failed tests; reasons include missing Customer supporting file for cross-app policy test, OD-2 dependency-closure source coupled with excluded updated unrelated tests, and test setup clearing DB URL for tests needing Prisma. Need resolve by including necessary tests/support (owner decision) or approved split/remediation; do not simply weaken CI.
4. **P0 — Backend DB-gated waitlist tests not green:** 9/10 files failed or skipped/failed setup on disposable DBs; at least one stale test expects old `QUEUED` behavior; contract suites require host ephemeral PostgreSQL `data_directory` matching guard; campaign/confirmation concurrency/fixture cleanup failures need investigation/fix. Re-run after fixes against fresh disposable DBs.
5. **P0 — Schema drift check not clean:** `prisma migrate diff` exit 2 for two truncated index names from migration #36 (`WaitlistConfirmationReconciliationEvent` indexes); migration SQL immutable; requires owner/Prisma schema decision/approved forward remediation or documented acceptance before claiming schema parity.
6. **P0/P1 — Security/dependency audit unresolved:** Backend 4 high/3 moderate advisories (Prisma/Swagger/etc.) with no accepted exception; security gate fails. Owner must approve/remediate per Phase 22B4 D6/D7 or upgrade path.
7. **P1 — Phase 23E hydration/HMR P1 unresolved:** `127.0.0.1:3000/waitlist` does not hydrate and HMR WebSocket fails; `localhost` hydrates; native form query leak risk remains. Not fixed; release blocker. No browser submission performed to avoid real email.
8. **P1 — CI remote execution/pinned SHA validation not performed:** workflows not committed/pushed (not authorized); Backend workflow sibling checkout requires owner-approved `ADMIN_PANEL_REPO_TOKEN` and `CUSTOMER_PLATFORM_REPO_TOKEN` and actual release SHAs in repository variables/inputs; no GitHub Actions run exists on immutable SHAs.
9. **P1 — Phase 23E open P1/P2 operational/product issues remain:** stuck `SENDING` recovery gap, stale `WaitlistNextSteps` copy/test, timeout alignment, delivery webhook/observability disabled, no direct-delivery kill switch, distributed rate limiting without Redis, Admin attempts copy, production preflight/backup/PITR, etc. Not resolved by candidate build.
10. **Note — OD-2 closure scope:** 75 previously `NOT_REQUIRED_RELEASE` dependency-closure files entered Backend candidate tree to satisfy whole-file inclusion; this expands release diff beyond waitlist; owner should explicitly accept/document or direct a later split. No SQL changes/deletions occurred.

---

## 10. Explicit list of actions not performed

- No branch created, switched, deleted, or renamed; no `release/waitlist-2027` created.
- No commit created (`git commit`/`commit-tree` not run); no HEAD/ref/worktree modification; no merge/rebase/cherry-pick/reset/clean/restore.
- No push, fetch, pull request, deployment, or staging/production action.
- No migration applied to existing local `doot_pg_concurrency_test`, remote, staging, or production database; only new disposable containers/databases were used and then removed.
- No migration SQL modified/renamed/deleted/recreated.
- No real email sent; no Resend API contact; no Resend/worker production enablement.
- No `.env` modified; no credentials printed; no production secrets/domains/config changed.
- No app process started, stopped, restarted, or signaled.
- No existing local database or container modified/deleted.
- No source code changed other than the three authorized CI workflow files; no `scripts/preview-waitlist-confirmation-email.ts` included; no docs/reports/unrelated files staged/added to candidate trees.
- No release branch/commit/push/deploy performed; the waitlist is **not live or deployed**.

---

## 11. Exact next actions required

1. **Owner decisions/remediation before rebuild:** authorize expanded companion supporting files for Customer/Admin (or otherwise approve their necessary changes), resolve Backend full/DB test failures (include updated tests needed by OD-2 closure or authorize split; fix stale DB test expectations/contract test harness), decide schema index-name drift remediation without silently editing migration SQL, and resolve/accept security audit findings with documented exception/expiry or upgrade. Fix/remediate hydration P1 or explicitly keep release blocked.
2. **Rebuild verified candidate trees** using the temporary-index procedure (no active index mutation), include newly approved files, rerun all checks/gates, record new candidate tree IDs and update candidate manifest (still no commits/branches until separately approved).
3. **Disposable replay/negative recheck** on fresh disposable PostgreSQL targets after any candidate change; verify 37/37 checksums/schema tests; never use existing development database/remote/production.
4. **After all gates pass and explicit owner approval (OD-10):** create local `release/waitlist-2027` refs via reviewed `git update-ref` without checking out/changing active index/worktree; review final candidate commit/tree first.
5. **After separate owner approval (OD-11):** create commits, push release branches, set repository variables/secrets with least-privilege read tokens (`WAITLIST_ADMIN_PANEL_SHA`, `WAITLIST_CUSTOMER_PLATFORM_SHA`, `ADMIN_PANEL_REPO_TOKEN`, `CUSTOMER_PLATFORM_REPO_TOKEN`), verify GitHub Actions on exact immutable SHAs, and update coordinated manifest with actual commit SHAs. No push/deploy performed in Phase 23F3B.
6. **Eventual deployment/production migration** requires separate approved phase with production preflight/backup/PITR, DNS/domain/Resend verification, Phase 23E P1/P2 closure, and explicit deployment authorization.
