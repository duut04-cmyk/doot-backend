# Phase 23F2 — Backend Migration Manifest and CI Release Integrity Report

**Date:** 2026-12-29  
**Repository audited:** `/home/codedrill/dutt/backend`  
**Cross-repository scope:** `/home/codedrill/dutt/backend`, `/home/codedrill/dutt/customer-platform`, `/home/codedrill/dutt/admin-panel`  
**Scope:** Strictly read-only Phase 23F2 audit of migration-manifest integrity, release workflow integrity, cross-repository release compatibility, and the 2027 waitlist release manifest. Only this report file was created. No source, test, workflow, migration, Git, index, branch, `.env`, database, or process change was made.

**Final verdict:** **MIGRATION OR CI REMEDIATION REQUIRED — RELEASE BLOCKED**

> **Qualification:** Local source/contract tests and the static migration/schema audit pass against the main worktree, and the local database has all 37 migrations applied with exact SHA-256 checksum matches. However, no committed waitlist release SHA exists in any of the three repositories; the Backend migration manifest is split across worktree (37), `HEAD` (26), and index (22); the active Backend index contains six staged migration deletions; and all three CI workflows are untracked or stale/untriggered with incorrect cross-repository coverage. Migration/CI remediation and owner approval are required before a release candidate exists. Phase 23E's P1/P2 findings also remain open and are not resolved by this audit.

---

## 1. Executive summary

### Verified facts

- Phase 23F1 and Phase 23E reports were read before this audit. Phase 23F1 identified `/home/codedrill/dutt/backend` on `workspace-waitlist-integration-2027` as the authoritative Backend worktree; all three waitlist-candidate branch refs (`workspace-waitlist-integration-2027`, `waitlist-integration-2027`, `waitlist-launch-2027`) still point to `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` and contain **0 waitlist paths in `HEAD` or index**.
- Fresh Backend migration counts: **worktree 37**, **`HEAD` 26**, **index 22**, **local database 37 applied / 0 rolled back / 0 unfinished**. The 26 migrations common to `HEAD` and the 22 indexed migrations are byte-identical to the worktree files; 0 worktree/HEAD or worktree/index content differences exist.
- Fresh Backend Git state: branch `workspace-waitlist-integration-2027`, `HEAD` `fbc5ffd`, status `351` default / `396` with `--untracked-files=all` (before creation of this report), staged `68` (`10 A`, `18 D`, `40 M`), unstaged `109`. Six of the 18 staged deletions are migration SQL files that still exist in the worktree and are identical to `HEAD`.
- Static migration integrity passed: 37 uniquely named, strictly sorted migration directories; no missing `migration.sql`; `postgresql` provider lock; 73 `CREATE TABLE` statements minus one historical `DROP TABLE` equals the 72 Prisma schema models; 64 created enum types equal the 64 Prisma schema enums; 222 unique index names with no duplicate created objects and no dependency-ordering issues.
- Local DB `_prisma_migrations` contains all 37 migration names applied, no rolled-back/unfinished rows, and **37/37 SHA-256 checksums match the current worktree SQL files byte-for-byte**.
- Backend CI workflow `.github/workflows/ci.yml` is **untracked** (0 workflow files in `HEAD` or index), triggers only `integration`, checks out Admin at `ref: control-panel` (0 waitlist paths), omits Customer Platform, and requires `secrets.ADMIN_PANEL_REPO_TOKEN`. Customer and Admin workflows have a staged deletion in the index plus an untracked worktree replacement; their triggers exclude active `waitlist-integration-2027` and any `release/waitlist-2027` branch.
- Cross-repository source/contract compatibility **passes locally**: fresh targeted mock-only suites passed Backend **3 files / 37 tests**, Customer **3 files / 36 tests**, and Admin **4 files / 84 tests**. Backend's cross-application policy test ran with the Customer workspace present and was not skipped. Release-level compatibility is nevertheless **blocked**: no repository has a committed waitlist release SHA and CI does not pin a compatible three-repository release trio.
- Temporary-index commit construction is **conditionally safe**: it writes only a temporary index path and new Git objects, and does not modify the active worktree, active index, `HEAD`, or branch refs. It requires prior index/patch backup, a reviewed external allowlist, refusal of `.env`, byte-for-byte migration verification, and owner approval before `git update-ref`.

### Blocker summary

- **Release-source blockers:** **1** (`RS-1`, P0): no committed waitlist release SHA in any repository; waitlist source is worktree-only.
- **Migration blockers:** **3** (`MIG-1` and `MIG-2` P0; `MIG-3` P1).
- **CI blockers:** **5** (`CI-1` through `CI-4` P0; `CI-5` P1).
- **Total migration/CI/release-source integrity blockers:** **9** (7 P0, 2 P1).
- **Cross-repository compatibility result:** current-worktree source/contract compatibility **PASS**; committed release compatibility **BLOCKED / NOT ESTABLISHED**.
- **Temporary-index strategy safety:** **CONDITIONALLY SAFE** (no active index/worktree/ref mutation; owner approval and verification conditions required).

---

## 2. Final verdict

**MIGRATION OR CI REMEDIATION REQUIRED — RELEASE BLOCKED**

Reason: the verified 37-migration Backend manifest is not present in any committed release state; the active index is unsafe and would delete six migrations if committed; none of the three repositories has a committed waitlist source SHA; and the CI workflows are untracked/stale, target the wrong branches and repositories, omit required gates, and cannot prove compatible three-repository release validation. This verdict remains blocked independently of the passing local contract tests.

---

## 3. Scope, safety boundaries, and evidence classification

- **Read-only constraints honored:** no branch creation/switching, worktree modification, staging/unstaging, commit/merge/rebase/reset/cherry-pick/push, deploy, `.env` modification, email/Resend contact, process restart/stop, migration command, migration edit/delete/rename, or workflow overwrite occurred.
- **Only workspace write:** `/home/codedrill/dutt/backend/docs/phase23f2-migration-and-ci-release-integrity-report.md`.
- **Database access:** read-only `BEGIN TRANSACTION READ ONLY` queries against the approved loopback database `127.0.0.1:5432/doot_pg_concurrency_test`; no writes, migrations, seeds, resets, or schema changes. `.env` values were not printed; its SHA-256 remained `e1c3f1059d7e39050366413bf07db0917f4ad1e18a45630d0a12212f27c3c27d`.
- **Tests:** targeted mock/in-memory suites only, with DB/test-DB/Redis URL variables removed and `WAITLIST_LAUNCH_ENABLED=false`, `WAITLIST_CONFIRMATION_EMAIL_WORKER_ENABLED=false`, `WAITLIST_CAMPAIGN_WORKER_ENABLED=false`. No running Backend configuration was modified and no database/email side effect occurred.
- **No migration execution or replay:** no `prisma migrate` command, SQL execution, reset, or disposable-database replay was performed. Static migration analysis, `prisma validate`, local read-only migration metadata/checksum queries, and targeted tests are the evidence base.
- **Evidence classification:**
  - **Verified facts:** fresh command outputs, repository status/ref checks, Git tree/index/blob comparisons, static SQL analysis, read-only DB metadata/checksum queries, workflow reads/YAML parse, source reads, and targeted test runs in this audit.
  - **Historical/context evidence:** Phase 23F1 branch/worktree inventory and Phase 23E full acceptance/test results; Phase 22B4 owner decision checklist and Phase 25 disposable-database audit for unresolved production migration gates.
  - **Owner approval required:** clean release commits/branches, exact allowlists, temporary-index commit construction, remote publication/push, CI workflow edits/triggers/topology/tokens/gates, disposable PostgreSQL replay, production migration preflight/backup/PITR, and any production/live action.

---

## 4. Prior-phase baseline and fresh repository state

### Phase 23F1 baseline carried forward

- Authoritative Backend source is the uncommitted main worktree `/home/codedrill/dutt/backend` (`workspace-waitlist-integration-2027` @ `fbc5ffd`), containing 36 waitlist modules, 43 waitlist test files, all 37 migration SQL files, and `waitlist.direct-email.service.ts`.
- Alternate Backend worktrees remain incomplete/divergent at the same commit: `backend-waitlist-integration-2027` has 35 migrations / 28 modules / 25 tests; `backend-waitlist-launch-2027` has 30 migrations / 28 modules / 25 tests. Neither contains `waitlist.direct-email.service.ts`.
- Phase 23F1 recommended an owner-approved clean `release/waitlist-2027` commit built from a reviewed allowlist using a temporary Git index, preserving the active worktree/index and all existing branches/worktrees.

### Fresh main-worktree state (Phase 23F2)

| Repository        | Branch                                | `HEAD`                                     | Status default / `-uall` | Staged / unstaged | Waitlist paths in `HEAD` / index | Workflow state                                                                                        |
| ----------------- | ------------------------------------- | ------------------------------------------ | -----------------------: | ----------------: | -------------------------------: | ----------------------------------------------------------------------------------------------------- |
| Backend           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` |              `351 / 396` |        `68 / 109` |                          `0 / 0` | `.github/workflows/ci.yml` untracked; `HEAD`/index workflow count `0`                                 |
| Customer Platform | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` |              `120 / 145` |         `51 / 62` |                          `0 / 0` | `HEAD` has old workflow at `[redesign]`; index has staged deletion; untracked replacement exists      |
| Admin Panel       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` |               `97 / 210` |         `49 / 56` |                          `0 / 0` | `HEAD` has old workflow at `[control-panel]`; index has staged deletion; untracked replacement exists |

- Backend status counts above are **before creation of this report**; this report is the only new untracked workspace file.
- Backend staged summary is `10 A`, `18 D`, `40 M`; unstaged `109 M`; no unmerged paths (`git diff --diff-filter=U` empty). The index is not a representation of the validated worktree.
- Backend remotes/refs: `origin git@github.com:duut04-cmyk/doot-backend.git`; existing remote-tracking refs contain no waitlist release branch. Customer remote is `git@github-dutt:duut04-cmyk/customer-platform.git`; Admin remote is `git@github.com:duut04-cmyk/duut-admin-panel.git`.
- 2027 waitlist source remains worktree-only in all three repositories: no committed or indexed waitlist path exists.

---

## 5. Backend migration manifest comparison and classification

### Count comparison

| Scope                                        | Migration SQL count | Observation                                                                                           |
| -------------------------------------------- | ------------------: | ----------------------------------------------------------------------------------------------------- |
| Main worktree `/home/codedrill/dutt/backend` |              **37** | Authoritative complete ordered set; 37 unique directories, 37 `migration.sql` files present           |
| `HEAD` (`fbc5ffd`)                           |              **26** | Missing 11 worktree migrations                                                                        |
| Git index (active/stale)                     |              **22** | Missing 15 worktree migrations; contains 6 staged deletions and 2 staged additions relative to `HEAD` |
| Local DB `_prisma_migrations` (read-only)    |              **37** | 37 applied, 0 rolled back, 0 unfinished; 37/37 checksums match worktree SQL                           |
| `backend-waitlist-integration-2027` worktree |              **35** | Missing latest 2 migrations; not authoritative                                                        |
| `backend-waitlist-launch-2027` worktree      |              **30** | Missing latest 7 migrations; not authoritative                                                        |

### Git-state classification of the 37 worktree migrations

- **20 tracked-unchanged:** present in worktree, `HEAD`, and index; all content identical.
- **6 `HEAD`-only / staged deletion (`D` in index):** file exists in worktree and is byte-identical to `HEAD`; index would delete it if committed:
  1. `20261123120000_refund_reconciliation_audit`
  2. `20261124120000_refresh_token_rotation`
  3. `20261125120000_operational_polling_claim`
  4. `20261126120000_refund_reconciliation_scheduler`
  5. `20261127120000_cancellation_active_unique`
  6. `20261215120000_refresh_session_coordination`
- **2 new staged additions (`A` in index, absent from `HEAD`):**
  1. `20261114120000_provider_api_audit_observability`
  2. `20261121120000_operator_finance_test_flags`
- **9 untracked new migrations (absent from both `HEAD` and index):**
  1. `20261114140000_provider_api_call_webhook_ingress`
  2. `20261115140000_orchestration_controlled_first_live_marker`
  3. `20261122120000_provider_cost_absorption`
  4. `20261216120000_add_waitlist_launch_2027`
  5. `20261216130000_add_waitlist_confirmation_provider_message_id`
  6. `20261216140000_add_waitlist_confirmation_claim_token`
  7. `20261216150000_add_launch_campaign_content`
  8. `20261225190000_phase19kc_confirmation_worker_activation_safety`
  9. `20261228120000_phase20b_automatic_rollout_and_canonical_email`

**11 worktree migrations absent from `HEAD`:** the 2 staged additions above plus the 9 untracked new migrations above.  
**15 worktree migrations absent from index:** the 6 staged-deletion migrations above plus the 9 untracked new migrations above.  
**Byte comparisons:** 26/26 worktree migrations present in `HEAD` are identical; 22/22 worktree migrations present in index are identical; 0 worktree/HEAD or worktree/index content differences. No migrations are renamed or deleted from the intended release manifest.

### Complete 37-migration worktree manifest (SHA-256)

`prisma/migrations/migration_lock.toml` is tracked unchanged (blob `044d57cdb0d5b5bff3475112359a4ee70439bf78`, provider `postgresql`).

|   # | Migration directory                                              | Worktree / Git state | `migration.sql` SHA-256                                            |
| --: | ---------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------ |
|   1 | `20260914043255_init_auth`                                       | tracked-unchanged    | `4f1da7185ab3763b0210cfa0c18d1cdeec13476f3091f2316d7ea15c75f62fc2` |
|   2 | `20260914113000_add_user_roles`                                  | tracked-unchanged    | `ef2a70a33b05e9fd62e34476237af8355b572e48e73f3dd8a5b37de4a284ef24` |
|   3 | `20260914120000_add_delivery_foundation`                         | tracked-unchanged    | `38ad217d06aeaf1951ffdfc31fd0e532c9cb72e815cd6cddae07c5b8d70f907d` |
|   4 | `20260914140000_add_provider_registry`                           | tracked-unchanged    | `12d91a5ec5bd9962a5340d5dae26c28624e87aab0264bad310eea83c32719d04` |
|   5 | `20260914160000_add_provider_webhook_events`                     | tracked-unchanged    | `1d9e572fac394b12b3926bdf210b4eff5a287ac5a03006bdf27b8c13f7179282` |
|   6 | `20260914190000_add_orchestration_models`                        | tracked-unchanged    | `ba29e69b8e8598a9468d6ac1cfb1a1b58ead3fbbf870162ca3d61b718babe4e6` |
|   7 | `20260914200000_add_provider_booking`                            | tracked-unchanged    | `e0517373b3458a51708ed05a5d88df0d214ac33bba35c207106886e072be2d94` |
|   8 | `20260914210000_add_operational_lifecycle`                       | tracked-unchanged    | `e075e63081cc5c1632c7133635ce816252122fb207cdf85638f8b0f12099e45c` |
|   9 | `20260915090000_add_rating_feedback`                             | tracked-unchanged    | `87085bb3ce97040dc218c6e99528ce60b61c084ccf0d9a73a4023fa796486bf7` |
|  10 | `20260915103000_password_reset_otp`                              | tracked-unchanged    | `d678cc983a3745aedf44ff2d21775e8e70f751846e39ee055c880f3e706173f4` |
|  11 | `20260915120000_split_phone_fields`                              | tracked-unchanged    | `f0d000ac4dd81420a7e8b5fd0396dbf4071460b6cf7e7615d07717f0a32727c6` |
|  12 | `20260915130000_add_cancellation_policy_snapshot`                | tracked-unchanged    | `388061fa47472fb96bffc150522f0b1db56357a9abc96f4ee3d91ef62decdd0f` |
|  13 | `20260915150000_add_delivery_location_coordinates`               | tracked-unchanged    | `4652a6f3c518a7e3ed5ba45432662561ccb3698a84b4391b0442f217a3ee458c` |
|  14 | `20260928120000_add_payment_domain`                              | tracked-unchanged    | `772d692c04fc41043c85e21d7470f539acc6aa263ff148ee5312d8fe2dc33f99` |
|  15 | `20260928180000_payment_cashfree_phase2a`                        | tracked-unchanged    | `d09585138826160562790c690f5052da0bca399b39df2902a596403dbe410490` |
|  16 | `20261010120000_delivery_rating_experience_dimensions`           | tracked-unchanged    | `b947d91ad377eb300b997b41a0c38f4eef3eb4b5054babb836a7bf6b2cf10250` |
|  17 | `20261024143000_add_platform_runtime_settings`                   | tracked-unchanged    | `a95df087c15f0413ac188ff2187d2e43b7f41cdf3cdf0626396fe4e345aa9e8f` |
|  18 | `20261024150000_add_platform_service_fee_runtime_setting`        | tracked-unchanged    | `ca60dbe52cffb7855ed16561a447ff6d3ff5885fe4b20edb27259d94d8df7baa` |
|  19 | `20261030120000_add_provider_auth_token`                         | tracked-unchanged    | `02b3a3487a532d6a8cdc82fe9b38f8eca816ac8ac9dd5eb1b49505e42cc3927b` |
|  20 | `20261031060303_add_provider_accounting`                         | tracked-unchanged    | `3c2638ee91f2b7b437a835a073e14aa4b5a66c251761bf30a4e1f61eb08350b8` |
|  21 | `20261114120000_provider_api_audit_observability`                | new staged (`A`)     | `0ae6f5baa1c448a65ffb2b6b338449367e401281de85863cd2f09e1bfa398804` |
|  22 | `20261114140000_provider_api_call_webhook_ingress`               | untracked            | `be9a3df1dba8fae020f15a974def97ea05f6aa18631e8b6c6cc75715db0b25c3` |
|  23 | `20261115140000_orchestration_controlled_first_live_marker`      | untracked            | `b86ed1d7322169b16b975fb54b57162017d8b6bccb6b610e53429257fa52b8b1` |
|  24 | `20261121120000_operator_finance_test_flags`                     | new staged (`A`)     | `fcaccb8ec0a2157d6d31546e09b18344282d21ea90142771425ce9f4d8a394af` |
|  25 | `20261122120000_provider_cost_absorption`                        | untracked            | `f5a49d4bf5000f40aa1f72ba11b928577723f46df9a4d2ef756fa14180f84ae9` |
|  26 | `20261123120000_refund_reconciliation_audit`                     | `HEAD` / index `D`   | `6c071394d5723fe2352c0c0d504e332ec5772776b95e5aa3fe03a4d6593d8cb8` |
|  27 | `20261124120000_refresh_token_rotation`                          | `HEAD` / index `D`   | `48ec93b93ab7950df3821ebd9956591fdafa3ce098f5f9c7492312bf157860ea` |
|  28 | `20261125120000_operational_polling_claim`                       | `HEAD` / index `D`   | `aca9a93f9b42ccc1fe8ac5e4bea20699e78903884342b4d274f77f7727443d7e` |
|  29 | `20261126120000_refund_reconciliation_scheduler`                 | `HEAD` / index `D`   | `4b36b5858d95766a25aa3c7755ef6496fc64687c175d95bc215627388900df98` |
|  30 | `20261127120000_cancellation_active_unique`                      | `HEAD` / index `D`   | `eeafe98284110aa9c2e926d5d6c8cb5220cc7a89c87edb533cc8103ba9c6ff0a` |
|  31 | `20261215120000_refresh_session_coordination`                    | `HEAD` / index `D`   | `3e42e3f19b5cb2a69c0a0ea00a82825977a5699fa68bd0b7b9d2e97812c84af5` |
|  32 | `20261216120000_add_waitlist_launch_2027`                        | untracked            | `573cf8dfa0dd3e101af633cc5bfbea01104fd3c43a034b4e95fa68cd955441a2` |
|  33 | `20261216130000_add_waitlist_confirmation_provider_message_id`   | untracked            | `0fcbe16a5e2e755a3049ee843a876576d575665316178d34ca92a85637514f98` |
|  34 | `20261216140000_add_waitlist_confirmation_claim_token`           | untracked            | `ddd5f11e9ead4e09d58f7ee00fdfe1efaac23d05302ecc3319523aaa83579c83` |
|  35 | `20261216150000_add_launch_campaign_content`                     | untracked            | `ffd9c30a14d68905c0398ccaac04eade9344db99fa331e2f7ea9971daede71d2` |
|  36 | `20261225190000_phase19kc_confirmation_worker_activation_safety` | untracked            | `b9bca0d4b228cf029e3dafcd3df3180130f394da735f2fa7c2d475957b74016c` |
|  37 | `20261228120000_phase20b_automatic_rollout_and_canonical_email`  | untracked            | `31fe7f98cb369569b3b139de6b54e6d700fc3f25ddf1da57c5d7351836512f9f` |

---

## 6. Migration content, schema, and local database integrity

- **Ordering/uniqueness:** 37 directories strictly sorted by lexical timestamp, all unique, each containing `migration.sql`; lock file provider `postgresql`, tracked and unchanged.
- **Static DDL object audit:** 73 `CREATE TABLE` statements (one historical `DROP TABLE IF EXISTS "PasswordResetToken"` in migration 10 yields 72 final tables), 64 `CREATE TYPE` enums, 222 unique created index names. Prisma schema has 72 `model` declarations and 64 `enum` declarations. No model lacks migration DDL and no final migration table lacks a schema model; enum sets match with zero differences.
- **Dependency/duplicate checks:** 0 duplicate created table/type/index names; 0 `ALTER TABLE`/`ALTER TYPE`/DML-before-create or missing-target issues. Added enum values are additive (`ALTER TYPE ... ADD VALUE`), with no enum renames/drops. No `RENAME`, `DELETE FROM`, or `TRUNCATE` statements were found in migration SQL.
- **Special migrations preserved unchanged:**
  - Migration 22 (`20261114140000_provider_api_call_webhook_ingress`) is comment-only with no DDL; intentional no-op preserved.
  - Migration 35 (`20261216150000_add_launch_campaign_content`) adds `body TEXT NOT NULL` and `subject TEXT NOT NULL` without defaults; safe on an empty table only and requires production row-count preflight.
  - Migration 37 (`20261228120000_phase20b_automatic_rollout_and_canonical_email`) contains a fail-safe `DO` block that aborts before DDL on duplicate normalized emails or noncanonical/blank emails, then adds `confirmationEmailAutoRolloutEligible`, an index, a unique functional index on `(lower(btrim(email)))`, and a canonical-format check constraint; production data preflight is required.
- **Prisma schema validation:** `prisma validate` passed offline (`The schema at prisma/schema.prisma is valid`). This validates schema syntax/relations, not database drift.
- **Local DB read-only verification:** transaction `READ ONLY`; `_prisma_migrations` has 37 rows, 37 applied, 0 rolled back, 0 unfinished; all 37 migration names match worktree directories; all 37 SHA-256 checksums match worktree SQL exactly. Public schema has 73 base tables = `_prisma_migrations` + 72 application tables; waitlist tables `WaitlistRegistration`, `LaunchCampaign`, and `LaunchCampaignRecipient` are present.
- **Limitations:** no fresh disposable PostgreSQL migration replay, no column-by-column schema diff/`prisma migrate diff`, no production database preflight, and no migration execution occurred in this read-only audit. Local DB state and static checks do not replace an owner-authorized fresh-chain replay or production data preflight.

---

## 7. Backend CI release workflow integrity

File: `/home/codedrill/dutt/backend/.github/workflows/ci.yml` (SHA-256 `ca4b1cb84b95a7ff4ec821cf54a5a4b939b9d3d6ad75efc4f4d11f0060b63178`; 80 lines). YAML parses successfully with one job `ci`.

| Check                    | Finding                                                                                                                                                              | Release impact                                                                                                                                                                                                                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git tracking             | Worktree file is untracked; `HEAD` and index contain 0 workflow files                                                                                                | CI definition is not part of any release SHA                                                                                                                                                                                                                                                                                 |
| Triggers                 | `push`/`pull_request` branches only `[integration]`; no `workflow_dispatch`                                                                                          | Excludes active `workspace-waitlist-integration-2027`, candidate `waitlist-integration-2027`/`waitlist-launch-2027`, and recommended `release/waitlist-2027`; workflow would not run on release branches                                                                                                                     |
| Backend checkout         | Checks out Backend into `path: backend`                                                                                                                              | Correct relative layout base                                                                                                                                                                                                                                                                                                 |
| Admin checkout           | Checks out `duut04-cmyk/duut-admin-panel` at `ref: control-panel` into `path: admin-panel`, using `secrets.ADMIN_PANEL_REPO_TOKEN`                                   | `control-panel` @ `834b157` has **0 waitlist paths**. Backend cross-app tests statically import `../../admin-panel/src/waitlist/waitlistCopy.ts` and other Admin source; missing path breaks Backend test execution and/or fails to test the release Admin source. Secret provisioning is also undocumented/owner-unapproved |
| Customer checkout        | None                                                                                                                                                                 | Backend `tests/waitlist.cross-application-policy-consistency.test.ts` reads Customer files via `../../customer-platform/` when present and uses `describe.skipIf(!hasCustomerWorkspace)`; without checkout, Customer cross-app checks are skipped, not passed                                                                |
| Sibling dependency scope | Backend `vitest.config.ts` aliases `@` to `../admin-panel/src`; 45 Backend test files contain 115 relative Admin/Customer references                                 | CI must provision pinned compatible sibling repositories or a dedicated contract job; current topology cannot validate release compatibility                                                                                                                                                                                 |
| Commands                 | Node 22; `npm ci` in Admin and Backend; Backend `typecheck`, `lint`, `prisma:validate`, `test`, `build`; placeholder non-secret DB URLs                              | Basic quality commands exist, but run against wrong/absent sibling refs                                                                                                                                                                                                                                                      |
| Release gates            | No migration inventory/order/checksum gate; no disposable PostgreSQL replay/integration job; no dependency/audit policy gate; no explicit worker/email safety checks | Required release gates from Phase 22B4 P1-09 remain absent                                                                                                                                                                                                                                                                   |
| Node pin                 | `node-version: "22"` (range) vs Backend `engines.node: 22.x`                                                                                                         | Minor P2 reproducibility risk; exact approved patch pin not set                                                                                                                                                                                                                                                              |

---

## 8. Customer and Admin CI release workflow integrity

### Customer Platform

File: `/home/codedrill/dutt/customer-platform/.github/workflows/ci.yml` (SHA-256 `b2e86ddbba9d303e28615443d328370de5b47e5743b491f86d8a1d079e5c75d0`; 83 lines); YAML valid, one `ci` job.

- **Git state:** `HEAD` tracks an older workflow triggered only on `[redesign]`; active index has a **staged deletion (`D`)** of the workflow path; the worktree replacement is **untracked**.
- **Triggers:** worktree replacement uses `[redesign, waitlist-launch-2027]` for push/PR; excludes active `waitlist-integration-2027` and recommended `release/waitlist-2027`; no `workflow_dispatch`.
- **Checks:** Node 22, `npm ci`, targeted Prettier check for a fixed waitlist file list, ESLint, production build, TypeScript typecheck, Vitest suite. The targeted Prettier list is a limited subset (P2/P3 coverage note).
- **Cross-repo gap:** no pinned Backend/Admin release SHA checkout or cross-repository contract job; CI cannot validate three-repo release compatibility. The workflow is not in the index/release state at all.

### Admin Panel

File: `/home/codedrill/dutt/admin-panel/.github/workflows/ci.yml` (SHA-256 `50ebd75e8b7a0ff9f04df4c86816e462819b8016846b2c3f4ffc9caf561a8604`; 65 lines); YAML valid, one `ci` job.

- **Git state:** `HEAD` tracks an older workflow triggered only on `[control-panel]`; active index has a **staged deletion (`D`)** of the workflow path; the worktree replacement is **untracked**.
- **Triggers:** worktree replacement uses `[control-panel, waitlist-launch-2027]` for push/PR; excludes active `waitlist-integration-2027` and recommended `release/waitlist-2027`; no `workflow_dispatch`.
- **Checks:** Node 22, `npm ci`, ESLint, production build, `typecheck`, `typecheck:tests`, Vitest suite, Prettier check on `tests vitest.config.mts tsconfig.test.json package.json`.
- **Cross-repo gap:** no pinned Backend/Customer release checkout or cross-repository compatibility job; workflow replacement is not tracked/indexed.

Neither Customer nor Admin has a clean committed workflow at its active branch, and neither workflow would trigger on the release branch or validate the exact three-repository release trio.

---

## 9. Cross-repository release compatibility

### Source-level contract compatibility (current worktrees): PASS

| Contract area                 | Backend                                                                                                                                                                                                                                                                                                                   | Customer Platform                                                                                                                                                                                                                                                                                                                                                                                       | Admin Panel                                                                                                                                                                                                        | Result                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Public registration response  | `{ success: true, data: { status, confirmationEmail }, message }`; `status` = `REGISTERED` / `ALREADY_REGISTERED`; `confirmationEmail` = `ACCEPTED` / `FAILED` / `RECONCILIATION_REQUIRED` / `NOT_SENT`; duplicate returns `ALREADY_REGISTERED` + `NOT_SENT`; Swagger documents inbox delivery unconfirmed for `ACCEPTED` | `waitlist.types.ts` matches; `waitlist.api.ts` strict parser rejects unknown/malformed/contradictory combinations and allows `REGISTERED` only with `ACCEPTED`/`FAILED`/`RECONCILIATION_REQUIRED`, `ALREADY_REGISTERED` only with `NOT_SENT`; endpoint `/waitlist`; form renders each outcome truthfully (accepted for sending, failed but saved, reconciliation unknown but saved, duplicate no email) | Admin detail/API validation accepts `WaitlistRegistration` statuses, delivery states/statuses, provider message ID, attempts; maps `SENT` to “Sent (accepted by provider)” with “Inbox delivery is not confirmed.” | **PASS** locally              |
| Readiness/direct delivery     | `/ready` exposes `directEmailDelivery: { mode: "direct", provider: "resend" }`, confirmation queue snapshot, no confirmation-worker requirement                                                                                                                                                                           | Not used directly for public form contract                                                                                                                                                                                                                                                                                                                                                              | Validation accepts direct/resend readiness; readiness panel displays direct confirmation delivery and optional campaign worker                                                                                     | **PASS** locally              |
| Policy/copy consistency       | Launch `2027-01-12T18:30:00.000Z`, cutoff `2027-01-12T18:29:59.000Z`, promotion fee/default fee/GST constants                                                                                                                                                                                                             | Customer copy/launch state aligned                                                                                                                                                                                                                                                                                                                                                                      | Admin copy aligned; no stale dates                                                                                                                                                                                 | **PASS** locally              |
| Test evidence                 | Targeted Backend 3 files / **37 tests** passed including cross-app policy test with Customer present (not skipped)                                                                                                                                                                                                        | Targeted Customer 3 files / **36 tests** passed                                                                                                                                                                                                                                                                                                                                                         | Targeted Admin 4 files / **84 tests** passed                                                                                                                                                                       | **PASS** locally              |
| Overall release compatibility | No committed release SHA; CI checks wrong Admin ref / skips Customer                                                                                                                                                                                                                                                      | No committed release SHA; workflow untracked/stale and triggers exclude active/release branch                                                                                                                                                                                                                                                                                                           | No committed release SHA; workflow untracked/stale and triggers exclude active/release branch                                                                                                                      | **BLOCKED / NOT ESTABLISHED** |

Additional notes:

- Fresh targeted tests were mock/in-memory only and did not prove clean-clone CI behavior or multi-repo pinned checkout behavior. Prior Phase 23E full targeted suites (Backend 15 files / 210 tests, Customer 10 files / 68 tests, Admin 14 files / 160 tests) also passed, but Phase 23E's verdict remains `LOCAL WAITLIST ACCEPTANCE FAILED — CRITICAL BLOCKERS IDENTIFIED` because P0/P1/P2 findings remain.
- Open Phase 23E issues relevant to compatibility/operational readiness remain unchanged: Customer `127.0.0.1` hydration/HMR failure; stuck `SENDING` recovery gap; stale `WaitlistNextSteps` queued copy/test; client/server timeout alignment; delivery observability/webhook disabled; no direct-delivery kill switch; local in-memory rate limiting without Redis; Admin attempts `1 / 5 maximum` copy; unresolved dependency/security exception decisions.
- **Cross-repository compatibility result:** current-worktree source/contract tests **PASS**, but committed release compatibility **BLOCKED/NOT VERIFIED** until clean commits and pinned CI execution exist.

---

## 10. Proposed release manifest and temporary-index strategy safety

### Proposed release manifest classification (owner approval required)

**Backend release commit (candidate `release/waitlist-2027` from `fbc5ffd`):**

- **Include after review:** all reviewed waitlist source/tests/support (36 waitlist module files and 43 waitlist test files plus referenced rate-limits/templates/integration wiring); `src/app.ts`, `src/server.ts`, `src/config/env.ts`, `src/routes/index.ts`, `prisma/schema.prisma`, `prisma/migrations/migration_lock.toml`, **all 37 `prisma/migrations/*/migration.sql` byte-for-byte unchanged**, package/lock files, `.env.example`, corrected `.github/workflows/ci.yml`, and any explicitly owner-approved supporting integration files.
- **Exclude unless explicitly approved:** `.env` (untracked/ignored; currently hash unchanged), `node_modules`/build outputs, local reports/audit artifacts, secrets, and unrelated uncommitted Shiprocket/provider/finance/auth changes outside the owner-approved waitlist release allowlist. Do not infer the allowlist from all 396 dirty status entries.
- **Minimum release counts to verify:** 37 migration SQL files, 36 Backend waitlist modules, 43 Backend waitlist tests; 37/37 migration SHA-256 values match the manifest in Section 5.

**Customer Platform and Admin Panel release commits:**

- Include reviewed waitlist source/tests/API routes/pages/BFF/types/support, required config/package/lock updates, and the corrected tracked `.github/workflows/ci.yml`; exclude `.env`, local artifacts, and unrelated unreviewed changes. The release manifest must pin exact compatible Backend/Customer/Admin SHAs together before CI validation.
- Directory-level counts observed: Customer 23 files under `src/waitlist` + `src/api/waitlist`; Admin 39 files under `src/waitlist` and 14 `tests/waitlist.*.test.ts` files, plus any waitlist API/pages/BFF/types outside those directories that the owner allowlist must include.

### Temporary-index strategy safety: CONDITIONALLY SAFE

The Phase 23F1 temporary-index method is safe for constructing the Backend release commit without disturbing active work:

- `GIT_INDEX_FILE=/tmp/opencode/.../index.release git read-tree HEAD` initializes only the temporary index from `HEAD`; it does not read or overwrite the active `.git/index`.
- Explicit `GIT_INDEX_FILE=... git add -- "$path"` stages reviewed worktree content into the temporary index only. It does not modify worktree files, the active index, or branch refs. It writes new loose Git objects into `.git/objects` (expected, non-destructive).
- `git write-tree` and `git commit-tree` create tree/commit objects only; they do not move `HEAD` or branches. Branch ref creation via `git update-ref refs/heads/release/waitlist-2027 "$COMMIT" 0000...` occurs only after owner review/approval.
- **Required safeguards:** back up `.git/index` and export staged/unstaged patches/status before any operations; use an external reviewed allowlist (not broad `git add -A`); verify `.env` is not staged; verify counts and byte-for-byte migration blob equality using `git cat-file`/`cmp`; verify no duplicate/extra allowlist paths; use a fresh temp index path; preserve the existing worktree/index/branches/worktrees. `core.autocrlf` is unset and no `.gitattributes` exists, reducing line-ending filter risk, but byte comparison still must be performed.
- **Caveat:** the temp-index method does not apply intentional deletions by itself (it starts from `HEAD`); if any intentional deletion is in the approved manifest, it must be handled explicitly via `git update-index --remove` and reviewed. Current evidence says the 18 staged deletions are stale (files exist identically), so none should be applied.

---

## 11. Blocker register and remediation plan

### Counts

- **Release-source blockers:** **1** (`RS-1`, P0).
- **Migration blockers:** **3** (`MIG-1`–`MIG-2` P0; `MIG-3` P1).
- **CI blockers:** **5** (`CI-1`–`CI-4` P0; `CI-5` P1).
- **Total integrity blockers:** **9** (7 P0, 2 P1).

| ID        | Severity | Finding                                                                                                                                                                                                                                          | Required remediation                                                                                                                                                                                                                   | Acceptance evidence                                                                                                                                                                                            |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RS-1**  | P0       | No committed waitlist release SHA exists in any repo; Backend/Customer/Admin `HEAD` and index waitlist path counts are 0/0; worktree-only source and stale indexes                                                                               | Owner-approved clean allowlisted release commits in all three repos; do not disturb current worktrees/indexes/branches                                                                                                                 | Three exact release SHAs reviewed; clean clone contains waitlist source/tests/config; no `.env` or local artifacts                                                                                             |
| **MIG-1** | P0       | Migration manifest split: worktree 37 / `HEAD` 26 / index 22; 11 worktree migrations absent from `HEAD`; 15 absent from index (6 staged `D` + 9 untracked); no committed manifest                                                                | Commit all 37 migration SQL files byte-for-byte unchanged in the Backend release commit with `migration_lock.toml`                                                                                                                     | Committed tree has 37 sorted unique migrations; all manifest SHA-256s match; 0 missing/extra and 0 content diffs from worktree                                                                                 |
| **MIG-2** | P0       | Active index has 6 staged migration deletions that still exist and match `HEAD` in worktree; committing index would delete six migrations; index also has 2 staged additions and stale unrelated entries                                         | Preserve index/patches; use temporary index with reviewed allowlist for release commit; never commit active index or use destructive restore/reset/clean                                                                               | Active `.git/index`, worktree, `HEAD`, and branch refs unchanged after temp-index build; candidate commit contains all 37; 6 deleted-index paths restored in commit                                            |
| **MIG-3** | P1       | No fresh disposable PostgreSQL 37-migration replay/schema-parity verification and no production preflight/backup/PITR for migration #35 `NOT NULL` campaign columns or #37 canonical-email fail-safe/check                                       | Separately owner-approved disposable PostgreSQL replay/integration and production read-only preflight (#35 row count, #37 duplicates/noncanonical, migration history/checksums, pooler/roles) + backup/PITR/restore rehearsal          | Fresh empty DB replay: 37/37 applied, schema parity/checksum evidence, DB-gated tests; production preflight/backup documented; no production migration without separate approval                               |
| **CI-1**  | P0       | Backend `.github/workflows/ci.yml` untracked; absent from `HEAD` and index                                                                                                                                                                       | Include corrected workflow in clean Backend release commit                                                                                                                                                                             | `.github/workflows/ci.yml` tracked in release SHA and visible in clean clone                                                                                                                                   |
| **CI-2**  | P0       | Backend CI triggers only `integration`; excludes active/candidate/release branches and has no `workflow_dispatch`                                                                                                                                | Update triggers to canonical release branch + approved active/PR policy + `workflow_dispatch`                                                                                                                                          | GitHub Actions run exists for approved release branch/PR and reports Backend job                                                                                                                               |
| **CI-3**  | P0       | Backend CI checks Admin at `ref: control-panel` (0 waitlist paths), omits Customer checkout; sibling-dependent Backend tests (45 files / 115 refs; `@` alias) cannot validate release source; `ADMIN_PANEL_REPO_TOKEN` provisioning undocumented | Replace `control-panel` with pinned compatible Admin release SHA and add pinned Customer checkout (or explicit three-repo contract job); define token/secret policy; do not let Customer cross-app tests skip                          | All Backend tests run against pinned Backend/Admin/Customer release SHAs; cross-app policy tests execute (not skipped) and pass                                                                                |
| **CI-4**  | P0       | Customer/Admin workflow files are staged-deleted in index with untracked replacements; triggers exclude active/release branches; no pinned three-repo release compatibility job                                                                  | Include corrected workflows in each release commit; trigger released branches; add pinned cross-repo compatibility job/checkout                                                                                                        | Customer/Admin workflows tracked in release SHAs; CI runs on release branch; pinned three-repo compatibility checks pass                                                                                       |
| **CI-5**  | P1       | Workflows lack migration inventory/order/checksum gate, disposable PostgreSQL integration/replay gate, dependency/audit policy gate, and explicit worker/email safety checks (Phase 22B4 P1-09)                                                  | Owner-approved workflow edits adding static migration/checksum gate, audit policy gate, worker/email safety guards; add DB job only after separate disposable-target authorization; optional Node exact pin/Customer Prettier coverage | CI logs show gates executed on exact release SHAs; migration gate passes on 37 files; audit/security and worker/email checks green or owner exception recorded; no CI database job uses production credentials |

**Remediation order (not executed in Phase 23F2):** owner approvals → backup evidence → temporary-index Backend release candidate + reviewed all-repo release commits → workflow edits tracked in commits → clean-clone/local build/test verification → owner-approved push/PR and GitHub Actions validation → separate disposable PostgreSQL replay/production preflight → Phase 23E P1/P2 remediation and re-audit → live-release review only.

---

## 12. Owner decisions required

1. **Release branch/commit strategy:** approve clean release branch names (recommended `release/waitlist-2027` per repo or owner-chosen canonical names) and when/whether to push to remotes; do not overwrite stale candidate branches/worktrees.
2. **Per-repo release allowlists:** approve exact include/exclude paths, including all 37 Backend migrations unchanged, waitlist source/tests/config/support, and workflow files; explicitly exclude `.env`, local reports/artifacts, secrets, and unrelated unreviewed changes unless individually approved.
3. **Temporary-index construction authorization:** approve creating candidate commits/objects without changing active worktree/index/branches, with backups and byte verification; approve branch ref creation only after candidate commit review.
4. **CI topology and tokens:** choose pinned three-repo CI checkout vs per-repo CI plus dedicated contract job; approve/configure private-repo tokens (`ADMIN_PANEL_REPO_TOKEN`, Customer repo token if required), exact pinned refs/SHAs, and branch protection/required checks.
5. **CI workflow changes and gates:** approve trigger correction (`release/waitlist-2027`, active/PR branches, `workflow_dispatch`), migration manifest/checksum gate, audit policy gate, worker/email safety guards, optional Node exact pin, and Customer formatting coverage. Disposable PostgreSQL CI job requires separate authorization.
6. **Database verification authorization:** separately approve fresh disposable PostgreSQL replay/integration, read-only production preflight for migration #35/#37, backup/PITR/restore rehearsal, and any later production migration execution strategy if data requires staged remediation.
7. **Open Phase 23E/Phase 22 decisions:** close Phase 23E P1/P2 findings and record security exception decisions (Prisma/Swagger) before any live-release approval; no live activation is authorized by this report.

---

## 13. Verification commands and expected evidence for the next phase

> Do **not** run mutation commands from this section during Phase 23F2. They are for a separately owner-approved implementation phase. All Backend commands assume `/home/codedrill/dutt/backend`; never use `git reset --hard`, `git clean`, `git checkout -f`, or destructive restore.

### A. Preserve current state before any approved staging/commit

```bash
set -euo pipefail
cd /home/codedrill/dutt/backend
umask 077
BACKUP_DIR=/tmp/opencode/phase23f2-backend-release-backup
mkdir -p "$BACKUP_DIR"
cp -a .git/index "$BACKUP_DIR/index.original"
git diff --cached --binary > "$BACKUP_DIR/staged-original.patch"
git diff --binary > "$BACKUP_DIR/unstaged-original.patch"
git status --short --untracked-files=all > "$BACKUP_DIR/status-original.txt"
tar --exclude='./.git' --exclude='./node_modules' --exclude='./.env' \
  --exclude='./.env.local' --exclude='./.env.production' \
  -czf "$BACKUP_DIR/worktree-excluding-secrets.tar.gz" .
```

### B. Candidate commit with temporary index (do not touch active index/worktree)

```bash
set -euo pipefail
cd /home/codedrill/dutt/backend
BACKUP_DIR=/tmp/opencode/phase23f2-backend-release-backup
IDX="$BACKUP_DIR/index.release"
ALLOWLIST="$BACKUP_DIR/approved-release-paths.txt"
: > "$IDX"
GIT_INDEX_FILE="$IDX" git read-tree HEAD
while IFS= read -r path; do
  [ -n "$path" ] || continue
  GIT_INDEX_FILE="$IDX" git add -- "$path"
done < "$ALLOWLIST"

# Must refuse .env and require the exact migration manifest.
if GIT_INDEX_FILE="$IDX" git ls-files --error-unmatch .env >/dev/null 2>&1; then
  echo "REFUSING: .env staged"; exit 1
fi
GIT_INDEX_FILE="$IDX" git diff --cached --check
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'prisma/migrations/*/migration.sql' | wc -l)" -eq 37
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'src/modules/waitlist/*' | wc -l)" -eq 36
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'tests/*waitlist*' | wc -l)" -eq 43

# Byte-for-byte migration verification against worktree files.
for f in prisma/migrations/*/migration.sql; do
  staged="$(GIT_INDEX_FILE="$IDX" git rev-parse ":$f")"
  worktree="$(git hash-object --no-filters "$f")"
  [ "$staged" = "$worktree" ] || { echo "MIGRATION MISMATCH: $f"; exit 1; }
  # Stronger raw byte check (works with no filters in this repo):
  cmp -s <(GIT_INDEX_FILE="$IDX" git cat-file blob ":$f") "$f" || {
    echo "RAW MIGRATION MISMATCH: $f"; exit 1;
  }
done

TREE="$(GIT_INDEX_FILE="$IDX" git write-tree)"
COMMIT="$(git commit-tree "$TREE" -p fbc5ffdfe1333b224ea74d873c51f19f971fe9cf \
  -m 'release: recover complete waitlist backend source and migration manifest')"
echo "candidate_tree=$TREE candidate_commit=$COMMIT"
git show --stat --oneline "$COMMIT"
git diff --name-status HEAD "$COMMIT"
```

Review the candidate commit/diff before any branch creation. Only after owner approval create the ref without checking it out:

```bash
git show-ref --verify --quiet refs/heads/release/waitlist-2027 && exit 1
git update-ref refs/heads/release/waitlist-2027 <reviewed-candidate-commit-sha> \
  0000000000000000000000000000000000000000
# Verify active index/worktree status unchanged from pre-work baseline.
```

### C. Clean-clone/local verification and CI evidence expected

- For all three release SHAs in a clean clone/workspace with pinned sibling layout: `npm ci`; Backend `npm run typecheck`, `npm run lint`, `npm run prisma:validate`, `npm test`, `npm run build`; Customer `npm run lint`, `npm run build`, `npm run typecheck`, `npm test`; Admin `npm run lint`, `npm run build`, `npm run typecheck`, `npm run typecheck:tests`, `npm test`, Prettier check.
- Backend tests must run with pinned compatible Admin and Customer release SHAs present; confirm `waitlist.cross-application-policy-consistency.test.ts` reports all tests executed and none skipped.
- Static migration gate in CI/clean clone: exactly 37 `prisma/migrations/*/migration.sql` files, strictly sorted/unique, every SHA-256 matches Section 5 manifest, `migration_lock.toml` provider `postgresql`; no SQL modified.
- GitHub Actions run on the exact release branch/SHAs must be green; verify workflow files tracked in those SHAs, triggers hit the release branch, pinned sibling SHAs are used, and no secret values are logged.
- Separately authorized disposable PostgreSQL phase: create isolated ephemeral target, apply clean 37-migration chain, verify 37/37 applied, schema parity/drift and DB-gated tests; for production, only after separate approval run read-only preflight for #35 (`LaunchCampaign` row count) and #37 (duplicate/noncanonical email checks), backup/PITR restore rehearsal, and migration window approval. No production credential or migration execution in CI/commit phase.

---

## 14. Residual risks and out-of-scope open findings

- **Phase 23E P1/P2 findings remain open:** Customer `127.0.0.1` hydration/HMR failure; no safe `SENDING` crash-recovery path; stale `WaitlistNextSteps` “queued” copy and test; client/backend timeout alignment; delivery observability/webhook disabled; no explicit direct-delivery kill switch; local in-memory rate limiting without Redis; Admin attempts denominator copy; unresolved dependency/security exception decisions. These are not fixed by release-source/CI remediation.
- **Production migration risk remains unverified:** migration #35 `NOT NULL` campaign columns and #37 canonical-email duplicate/noncanonical precheck require production read-only preflight, backup/PITR, and an authorized migration plan; existing local DB has 37/37 applied but is not production evidence.
- **No fresh disposable replay/drift proof:** static migration analysis, local DB checksum match, and mocked tests do not replace fresh-chain PostgreSQL execution and schema/drift verification.
- **Worktree contamination risk:** all three repos have extensive dirty/untracked work; a broad `git add`/commit would include unrelated files, reports, or secrets. Only explicit owner-approved allowlists are safe.
- **History/reproducibility risk:** no committed waitlist release SHA exists anywhere; CI evidence on local worktree is not reproducible from a clean clone until commits and pinned workflows exist.
- **Boundary confirmation:** no migration SQL, source, test, workflow, config, `.env`, database, process, or Git state was modified in Phase 23F2; no real email/Resend contact occurred. The only workspace write is this report. Phase 23D2 evidence remains historical provider-acceptance evidence, not a new live test.

---

## 15. Exact recommended next phase

**Recommended next phase: Phase 23F3 — Owner-Approved Release-Source, Migration-Manifest, and CI Remediation**

Bounded scope for Phase 23F3 (only after explicit owner decisions in Section 12):

1. Preserve current worktrees/indexes/patches and construct clean owner-approved release commits in all three repositories (Backend via temporary index, including all 37 migrations byte-for-byte unchanged; Customer/Admin including reviewed waitlist source/config and corrected workflows).
2. Correct CI workflow triggers, pinned compatible three-repository checkouts/SHAs, token policy, and required migration/checksum, security/audit, and worker/email safety gates; track all workflows in the release commits.
3. Verify exact release SHAs in clean clones/workspaces and GitHub Actions; confirm Backend cross-app tests execute against pinned Admin/Customer SHAs and are not skipped.
4. In a separately authorized database phase, run disposable PostgreSQL 37-migration replay/schema-parity checks and production read-only preflight/backup/PITR for #35/#37; do not execute production migrations or deploy in Phase 23F3 without separate approval.
5. Remediate/close the open Phase 23E P1/P2 product and operational findings and re-run the acceptance/release-readiness audit before any production or real-email activation.

**Final verdict remains:** **MIGRATION OR CI REMEDIATION REQUIRED — RELEASE BLOCKED**
