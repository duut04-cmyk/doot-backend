# Backend Phase 25 — Disposable PostgreSQL Verification & Release-Candidate Audit

Generated: 2026-12-17

## A. Executive verdict

**`DATABASE VALIDATION BLOCKED — DISPOSABLE DATABASE UNAVAILABLE`**

No genuinely disposable local PostgreSQL target could be conclusively verified in Stage A. In accordance with the stop condition, no database was created, reset, seeded, migrated, or tested, and no connection was made to any approved target.

Completed without a database:

- Read-only database and test-helper discovery.
- Static audit of all 35 migration directories, including exact-source verification for the nine integration migrations and review of the campaign-content migration.
- Complete non-database regression validation: Prisma schema validation, typecheck, lint, build, full test suite, and formatting classification.
- Final static security, feature-default, and release-candidate review.

Results:

- Prisma schema validation, typecheck, lint, build, and the non-database test suite all pass.
- Full suite result: **262 test files passed, 11 skipped (273 total); 1,733 tests passed, 41 skipped (1,774 total); 0 failed**.
- The 11 database-gated files / 41 tests remain **unexecuted and unverified** because no disposable target exists and `TEST_DATABASE_URL` is unset.
- `format:check` still reports the same **197 production-baseline files**; all 63 Waitlist-only files pass Prettier, and no new formatting regression was introduced.
- All production feature flags remain at their existing safe defaults; no production database, environment, deployment, email provider, campaign, or provider booking operation was touched.

---

## B. Database discovery

### Environment inspection (read-only)

| Area                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL client                           | `psql` and `pg_isready` report PostgreSQL **16.2 (Ubuntu 16.2-1.pgdg23.04+1)**.                                                                                                                                                                                                                                                                                                                                         |
| Local PostgreSQL service                    | System cluster `16/main` is online on port `5432`, owned by OS user `postgres`, with data directory `/var/lib/postgresql/16/main` (`drwx------`, postgres:postgres).                                                                                                                                                                                                                                                    |
| Local database enumeration / access         | A read-only local socket connection as the current workspace user prompted for a password and failed with `fe_sendauth: no password supplied`. Database names could not be enumerated safely without credentials. Non-interactive `sudo` is unavailable (`sudo-nopasswd=no`).                                                                                                                                           |
| Workspace environment                       | The integration workspace contains only `.env.example`; no `.env` file exists. No `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, or `TEST_DIRECT_URL` variable names are present in the current shell environment. No URL or credential value was printed.                                                                                                                                                          |
| Docker availability                         | Docker client/server **25.0.2** is installed and responsive; Docker root is `/var/lib/docker` with `overlay2`. Local `postgres:17` and `postgres:16-alpine` images are present.                                                                                                                                                                                                                                         |
| Stopped Postgres containers                 | Existing stopped containers were observed: `doot-pg-local` (`postgres:16-alpine`, created 2026-10-30, exited, 1 mount, bridge network) and `backend-postgres-1` (`pgvector/pgvector:pg16`, created 2026-03-31, exited, 1 mount, `backend_default` network). Neither was started, inspected internally, or used; ownership, contents, and intended purpose are unverified. No running database container was identified. |
| Project test database helper                | `tests/helpers/postgres-concurrency-test-database.ts` accepts only `postgresql:`/`postgres:` URLs, rejects hosted providers (`supabase.co`, `amazonaws.com`, `neon.tech`, `render.com`, `herokuapp.com`), restricts hosts to `localhost`, `127.0.0.1`, or `::1`, and requires database name exactly `doot_pg_concurrency_test`.                                                                                         |
| Test setup behavior                         | `tests/setup.ts` clears `DATABASE_URL` and `DIRECT_URL` when `TEST_DATABASE_URL` is unset. The 11 database integration files self-skip when the validated `TEST_DATABASE_URL` is absent.                                                                                                                                                                                                                                |
| Migration / schema assumptions              | Database tests use `PrismaClient` directly with the validated `TEST_DATABASE_URL`; they do not run migrations, resets, seeds, or `prisma db push`. They assume an already-migrated schema.                                                                                                                                                                                                                              |
| Cleanup / isolation                         | Cleanup uses Prisma `deleteMany` against test-created records or tracked IDs. `auth.refresh-coordination.postgres.integration.test.ts` deletes **all rows** from `RefreshRotation`, `RefreshToken`, `RefreshSession`, and `User` in `beforeEach`, so it must only ever run against a fully isolated disposable database. No test invokes `TRUNCATE`, schema drops, or destructive database-wide resets.                 |
| Required PostgreSQL features                | Prisma datasource provider is `postgresql`; no `CREATE EXTENSION` statements appear in the migration chain. The chain uses standard PostgreSQL UUID/TEXT/JSONB types, enums (including `ALTER TYPE ... ADD VALUE IF NOT EXISTS`), foreign keys, and unique/ordinary indexes. PostgreSQL 16/17 satisfies these requirements.                                                                                             |
| Static external-dependency scan of DB tests | No external network endpoints, real API keys, or remote database hosts were found in the 11 database-gated test files. They still require explicit approval and an isolated local target before execution.                                                                                                                                                                                                              |

### Disposable safety classification

| Discovered target                                                             | Classification                                     | Reason                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System cluster `16/main` on local port `5432` (`/var/lib/postgresql/16/main`) | **`LOCAL DATABASE — OWNERSHIP/SAFETY UNVERIFIED`** | System-owned shared cluster; current user cannot authenticate or enumerate databases without a password; no evidence it is empty, dedicated to this project, or isolated from production/shared development data. It was not used. |
| Existing stopped containers `doot-pg-local` and `backend-postgres-1`          | **`LOCAL DATABASE — OWNERSHIP/SAFETY UNVERIFIED`** | Pre-existing persistent containers with unknown ownership/data and mounts; not created for this phase and not started or inspected internally. They are not eligible disposable targets without owner verification and approval.   |
| Verified disposable target for Stage D/E                                      | **`NO DATABASE AVAILABLE`**                        | No local database target has been verified as genuinely disposable.                                                                                                                                                                |

### Stage C approval status and proposed next action

**No database mutation has been requested or approved yet, and none was performed.** The discovery stop condition applies. This report stops before Stage C approval and requests explicit owner approval for the next action.

Proposed target for owner approval: create a **new, isolated, local Docker PostgreSQL instance** dedicated solely to Phase 25 validation, for example:

- New uniquely named container (not reuse of `doot-pg-local` or `backend-postgres-1`).
- Local image `postgres:16-alpine` or `postgres:17` (both already present).
- Port bound only to `127.0.0.1` on an owner-approved unused local port.
- Dedicated new volume/tmpfs storage, with only the required database `doot_pg_concurrency_test` (the database name mandated by the existing test helper).
- No production credentials, no remote/Supabase connection, and no shared development data.
- Container lifecycle and cleanup plan explicitly approved by the owner at the same time.

Creating or starting such a container is a database mutation and will not occur until the owner explicitly approves this target. If the owner instead identifies an existing local target as disposable, the owner must provide its identity and isolation evidence and explicitly approve its use; no `local`/`test` name will be treated as proof of disposability. Backup/restore work is outside this phase and has not begun.

---

## C. Migration-chain results

### Static chain audit

- **Total migration directories:** 35, all uniquely named with unique timestamps and sorted chronologically.
- **Nine integration migrations:** all present and byte-identical to their authoritative source migration SQL (hashes below).
- **All production migration history preserved:** all 31 production migrations (the five listed production integration migrations plus the other 26 historical production migrations) are byte-identical to the original production baseline. The four Waitlist migrations are byte-identical to the Waitlist source.
- **No duplicate created objects:** no duplicate created table, enum/type, or index names across the 35 migrations (70 unique `CREATE TABLE` names include the legacy table later dropped by historical migration 10; 62 enum/type names; 206 index names).
- **Ordering and dependencies:** every `ALTER TABLE` target exists in the same or an earlier migration (static ordering check found no `ALTER_BEFORE_CREATE` issues). Waitlist tables are created before their indexes and foreign keys; the `LaunchCampaign` foreign key references `User` from earlier production history; `LaunchCampaignRecipient` references `LaunchCampaign` and `WaitlistRegistration` after those tables exist.
- **Enum evolution:** production migration 25 adds enum values with `IF NOT EXISTS`; Waitlist migration 32 creates four new enums. No enum renames or drops occur in the nine integration migrations.
- **Destructive operations:** none of the nine integration migrations contains a drop, truncate, delete, column/table rename, or destructive rewrite. The only destructive statements in the full chain are historical production drops in migrations 10 and 11 (`DROP TABLE IF EXISTS "PasswordResetToken"` and old phone-column drops), preserved unchanged from the production baseline.
- **Actual execution:** **not performed** — blocked by absence of an approved disposable database. No `prisma migrate deploy`, `prisma migrate dev`, `prisma migrate status`, `prisma db push`, reset, or migration SQL execution was run.

### Exact migration-name verification

The requested list named `20261115120000_orchestration_controlled_first_live_marker` for production migration #3. That directory **does not exist** in the repository. The actual production-baseline migration directory is **`20261115140000_orchestration_controlled_first_live_marker`**, and it matches the original production source exactly. This is the same path identified in Phase 24 and is not a missing or renamed integration migration.

### All nine integration migrations

| #   | Actual migration directory                                     | Source                                                                   | SQL SHA-256                                                        | Actual execution result        | Dependencies / operation summary                                                                                                                                                                                                                                                                                                                                                  |
| --- | -------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `20261114120000_provider_api_audit_observability`              | Production                                                               | `0ae6f5baa1c448a65ffb2b6b338449367e401281de85863cd2f09e1bfa398804` | Not executed — Stage D blocked | Creates `ProviderApiCallOutcome` and `TrackingPublicationStatus` enums, `ProviderApiCall` and `TrackingPublicationEvent` tables, and indexes; alters existing `ProviderWebhookEvent` adding nullable `deliveryId`/`correlationId` and `processingAttempts INTEGER NOT NULL DEFAULT 0`. Historical production migration; must not be reapplied or altered.                         |
| 2   | `20261114140000_provider_api_call_webhook_ingress`             | Production                                                               | `be9a3df1dba8fae020f15a974def97ea05f6aa18631e8b6c6cc7575db0b25c3`  | Not executed — Stage D blocked | Comment-only migration; no DDL, no additional dependencies beyond the webhook schema extended in migration 1. Historical production migration; must not be reapplied or altered.                                                                                                                                                                                                  |
| 3   | `20261115140000_orchestration_controlled_first_live_marker`    | Production (actual directory; requested `20261115120000` does not exist) | `b86ed1d7322169b16b975fb54b57162017d8b6bccb6b610e53429257fa52b8b1` | Not executed — Stage D blocked | Adds `OrchestrationOption.controlledFirstLiveSelection BOOLEAN NOT NULL DEFAULT false` on the existing table from migration 6. Historical production migration; must not be reapplied or altered.                                                                                                                                                                                 |
| 4   | `20261121120000_operator_finance_test_flags`                   | Production                                                               | `fcaccb8ec0a2157d6d31546e09b18344282d21ea90142771425ce9f4d8a394af` | Not executed — Stage D blocked | Adds `isOperatorFinanceTest BOOLEAN NOT NULL DEFAULT false` to `Payment`, `Refund`, and `LedgerEntry`; creates three indexes on existing payment/finance tables. Historical production migration; must not be reapplied or altered.                                                                                                                                               |
| 5   | `20261122120000_provider_cost_absorption`                      | Production                                                               | `f5a49d4bf5000f40aa1f72ba11b928577723f46df9a4d2ef756fa14180f84ae9` | Not executed — Stage D blocked | Creates `ProviderCostAbsorptionDecision` enum; adds `PENDING_COST`/`HOLD` to `ProviderBookingStatus` and `PROVIDER_COST_ABSORPTION` to `LedgerEntryType` with `IF NOT EXISTS`; adds nullable/defaulted provider-cost fields to existing `ProviderBooking` and a conditional index. Historical production migration with separate approval note; must not be reapplied or altered. |
| 6   | `20261216120000_add_waitlist_launch_2027`                      | Waitlist                                                                 | `573cf8dfa0dd3e101af633cc5bfbea01104fd3c43a034b4e95fa68cd955441a2` | Not executed — Stage D blocked | Creates four Waitlist enums and `WaitlistRegistration`, `LaunchCampaign`, and `LaunchCampaignRecipient` tables with unique/index constraints; adds foreign keys after table creation (`LaunchCampaign` → `User`, recipient → campaign/registration). Production application status unverified; requires separate approved migration phase.                                        |
| 7   | `20261216130000_add_waitlist_confirmation_provider_message_id` | Waitlist                                                                 | `0fcbe16a5e2e755a3049ee843a876576d575665316178d34ca92a85637514f98` | Not executed — Stage D blocked | Adds nullable `WaitlistRegistration.confirmationEmailProviderMessageId TEXT` to the table created in migration 6. Production application status unverified.                                                                                                                                                                                                                       |
| 8   | `20261216140000_add_waitlist_confirmation_claim_token`         | Waitlist                                                                 | `ddd5f11e9ead4e09d58f7ee00fdfe1efaac23d05302ecc3319523aaa83579c83` | Not executed — Stage D blocked | Adds nullable `WaitlistRegistration.confirmationEmailClaimToken TEXT` to the table created in migration 6. Production application status unverified.                                                                                                                                                                                                                              |
| 9   | `20261216150000_add_launch_campaign_content`                   | Waitlist                                                                 | `ffd9c30a14d68905c0398ccaac04eade9344db99fa331e2f7ea9971daede71d2` | Not executed — Stage D blocked | Adds `body TEXT NOT NULL` and `subject TEXT NOT NULL` without defaults to `LaunchCampaign` created in migration 6. See campaign-content assessment below. Production application status unverified.                                                                                                                                                                               |

### Schema validation, migration status, and fresh-chain status

- **Prisma schema validation:** passed (`./node_modules/.bin/prisma validate` exit 0, schema valid) using non-secret dummy local placeholder URLs; no database connection was made.
- **Prisma Client generation:** passed during `npm run build` (`prisma generate`, Prisma Client v6.19.3).
- **Prisma migration status inspection:** not run — blocked; no approved database.
- **Fresh migration-chain execution against an empty disposable database:** not run — blocked; therefore actual resulting tables/columns/enums/indexes/FKs and schema-to-database parity remain unverified. Static evidence is consistent with the validated Prisma schema (69 models, 62 enums in the integration schema), but static inspection is not a substitute for executing the chain on PostgreSQL.

### Special review: `20261216150000_add_launch_campaign_content`

- The migration adds `body` and `subject` as `TEXT NOT NULL` with no defaults and no backfill.
- **On an empty/fresh database:** the migration chain is statically safe. `20261216120000` creates `LaunchCampaign` empty, no migration inserts rows, and PostgreSQL can add `NOT NULL` columns without defaults to an empty table. Actual execution remains unverified until Stage D.
- **If `LaunchCampaign` already contains rows:** applying this migration as written will fail, because PostgreSQL must reject `NOT NULL` columns without defaults/backfill when existing rows exist. This could occur only if the earlier Waitlist migration `20261216120000` was already applied to that database and at least one campaign row was created.
- **Could production already contain campaign records?** This cannot be determined from the repository or from read-only discovery because no production database connection was permitted, and production application status of the four Waitlist migrations is unverified. If the Waitlist migrations have never been applied to production, migration 6 will create an empty table and migration 9 is safe. If migration 6 was ever applied to production or a shared environment and campaigns exist, a preflight row count is essential.
- **Required preflight and proposed correction (not applied):** before any future approved production application of migration 9, verify whether the Waitlist base migration is applied and check whether `LaunchCampaign` contains rows. If zero rows, the existing migration can proceed as part of the approved chain. If rows exist, **do not run migration 9 as-is and do not modify historical migration SQL merely for testing**; stop and use a separately approved staged strategy such as adding nullable columns, backfilling approved subject/body content, then setting `NOT NULL`. No historical migration SQL was modified in this phase. This is recorded as a production-migration blocker.

---

## D. Database test results

### Execution summary

Because Stage A found no verified disposable database, Stage E was not started. To document exact current test counts without contacting any database, the 11 files were executed with all database environment variables unset and `TEST_DATABASE_URL` absent; every suite self-skipped through its validated-URL guard.

- **Command:** `env -u DATABASE_URL -u DIRECT_URL -u TEST_DATABASE_URL -u TEST_DIRECT_URL ./node_modules/.bin/vitest run <the 11 files listed below> --reporter=json --outputFile=/tmp/opencode/phase25-db-gated-skip.json`
- **Collected result:** **11 test files skipped (11), 41 tests skipped (41), 0 passed, 0 failed**; self-skip run exit 0; collection/skip duration **1.31s** in the reporter run (0 ms test execution).
- **Database connection or data mutation:** none. No cleanup was required or executed because no test body ran.
- **Failure details:** none; every test is blocked by missing verified disposable target / unset `TEST_DATABASE_URL`, not by an assertion failure.
- **Commands executed against a real test database:** none.

### Per-file results

| Test file                                                              | Collected tests | Passed | Failed | Skipped | Isolation/cleanup summary (static inspection)                                                                                                                                                                       |
| ---------------------------------------------------------------------- | --------------: | -----: | -----: | ------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth.refresh-coordination.postgres.integration.test.ts`         |               6 |      0 |      0 |       6 | Uses explicit Prisma client; `beforeEach` deletes all `RefreshRotation`, `RefreshToken`, `RefreshSession`, and `User` rows. Strictly requires an isolated disposable database.                                      |
| `tests/booking-provider-cost-admin.queue.prisma.integration.test.ts`   |               4 |      0 |      0 |       4 | Seeds test provider/delivery/booking data; `afterAll` cleans tracked child rows and test user by recorded IDs. Requires migrated schema.                                                                            |
| `tests/payment.postgres-concurrency.integration.test.ts`               |               5 |      0 |      0 |       5 | Creates test user/delivery/payment per test; `afterEach` deletes refunds, ledger entries, attempts, payment, delivery, and user by tracked IDs; opens extra Prisma client to test `FOR UPDATE` locking.             |
| `tests/shiprocket-auth.postgres-concurrency.integration.test.ts`       |               3 |      0 |      0 |       3 | Creates test provider/token rows; cleans them by provider ID in `beforeEach`/`afterAll`; tests transactional lease, conditional save, advisory lock concurrency.                                                    |
| `tests/shiprocket-delivery-link.prisma.integration.test.ts`            |               1 |      0 |      0 |       1 | Creates test user/delivery/provider-booking rows; `afterAll` deletes them by tracked IDs.                                                                                                                           |
| `tests/shiprocket-provider-webhook.matched.prisma.integration.test.ts` |               7 |      0 |      0 |       7 | Uses in-process app/DB route with test data; `afterAll` deletes tracking points, webhook events, bookings, deliveries, provider, and user by tracked IDs; no external provider network dependency found statically. |
| `tests/waitlist.campaign.postgres.integration.test.ts`                 |               5 |      0 |      0 |       5 | `afterEach` deletes test-created campaigns, registrations, and users by tracked IDs/emails; exercises concurrent starts, retry, claims, stale-token ownership.                                                      |
| `tests/waitlist.confirmation-email.postgres.integration.test.ts`       |               3 |      0 |      0 |       3 | `afterEach` deletes campaign recipients and waitlist registrations by tracked test email; exercises concurrent claims, stale recovery, old-token protection.                                                        |
| `tests/waitlist.confirmation-email-retry.postgres.integration.test.ts` |               4 |      0 |      0 |       4 | Resets pause hook; `afterEach` deletes recipients/registrations by tracked test email; exercises atomic requeue, concurrent retry, old-claim invalidation.                                                          |
| `tests/waitlist.readiness.postgres.integration.test.ts`                |               2 |      0 |      0 |       2 | `afterEach` deletes test campaigns, registrations, and users by tracked IDs/emails; queries oldest-pending ordering and empty queue.                                                                                |
| `tests/waitlist.registration.postgres.integration.test.ts`             |               1 |      0 |      0 |       1 | `afterEach` deletes recipients/registrations by tracked test email; exercises concurrent duplicate normalized-email registration and unique-email behavior.                                                         |
| **Total**                                                              |          **41** |  **0** |  **0** |  **41** | All 11 files self-skipped because `TEST_DATABASE_URL` was unset; no test ran.                                                                                                                                       |

### Concurrency and transactional findings

**No empirical PostgreSQL concurrency/transactional findings are available because Stage E is blocked.** The following required areas remain completely unverified against real PostgreSQL constraints, row locks, transactions, and concurrency; passing in-memory/unit tests elsewhere in the suite does not establish database behavior:

- Waitlist concurrent duplicate registration, unique-email conflict behavior, cutoff boundary behavior during concurrent inserts, duplicate response with concurrent transactions, rollback behavior, and rate-limit persistence assumptions.
- Confirmation worker concurrent claims, claim-token ownership, expired-lease recovery, retry persistence, stale-worker protection, and Resend idempotency-key persistence in PostgreSQL.
- Campaign recipient snapshot uniqueness, duplicate-start prevention, concurrent campaign starts at the exact launch boundary, lease recovery, failed-recipient retry, old-token rejection, and prevention of duplicate deliveries.
- Persisted customer identity, frozen quote snapshots, stale-quote reevaluation, payment amount integrity, refund amount integrity, and payment/refund idempotency in PostgreSQL concurrency scenarios.
- Provider webhook idempotency under concurrent delivery, provider API audit persistence, scheduled-job lock ownership under real database coordination, refund reconciliation concurrency, provider-cost ledger consistency, and operator-finance test isolation.
- Actual constraint/index/enum/foreign-key creation and the full migration chain from an empty database.

---

## E. Regression results

### Commands executed and actual results

| Check                            | Command                                                                                                                                 | Actual result                                                                                                                                       |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript type check            | `npm run typecheck`                                                                                                                     | **Exit 0**; `tsc -p tsconfig.json --noEmit` succeeded; 20s.                                                                                         |
| ESLint                           | `npm run lint`                                                                                                                          | **Exit 0**; 0 errors, 43 warnings (all existing production-baseline warnings); 15s.                                                                 |
| Production build                 | `npm run build`                                                                                                                         | **Exit 0**; Prisma Client v6.19.3 generated and `tsc -p tsconfig.json` compiled; 22s.                                                               |
| Prisma schema validation         | `DIRECT_URL='<non-secret localhost placeholder>' DATABASE_URL='<non-secret localhost placeholder>' ./node_modules/.bin/prisma validate` | **Exit 0**; schema at `prisma/schema.prisma` is valid. Placeholder syntax-only values were used locally; no database connection was made.           |
| Complete non-database test suite | `env -u DATABASE_URL -u DIRECT_URL -u TEST_DATABASE_URL -u TEST_DIRECT_URL npm test`                                                    | **Exit 0**; **262 test files passed, 11 skipped (273 total)**; **1,733 tests passed, 41 skipped (1,774 total)**; **0 failed**; duration **50.85s**. |
| Formatting check                 | `npm run format:check`                                                                                                                  | **Exit 1**; **197 files** reported as unformatted (see classification below). No production code was mass-formatted.                                |

### Formatting classification

- **197 failed files:** every one of the 197 also fails Prettier when checked at its original production-baseline path in `/home/codedrill/dutt/backend`. The failures are inherited production formatting debt, not new Waitlist source imports.
- **Waitlist-only files:** **0 failures — 63 of 63 Waitlist-only imported files pass Prettier.**
- **Shared/reconciled failures:** only `src/config/env.ts`, `src/modules/booking/booking.service.ts`, and `src/modules/orchestration/orchestration.service.ts` are among the 197 failed paths. Their original production versions fail Prettier too, while their Waitlist source versions pass Prettier; the merged files retain production-origin formatting and were not reformatted to avoid unrelated production churn.
- **Four Phase 24 test-env tweaks:** the two test files that fail Prettier (`tests/shiprocket-first-live-lifecycle.test.ts`, `tests/shiprocket-controlled-first-live-stub-payment.gateway-isolation.test.ts`) already failed Prettier in the original production baseline; the other two modified tests are formatted. Assertions were not changed.
- **Other shared files:** three shared files that took reviewed Waitlist versions (`src/app.ts`, `src/infrastructure/email/email.service.ts`, `tests/helpers/email-test-helpers.ts`) now pass Prettier where their original production versions failed; the remaining shared files are formatted or were already passing.
- **Classification conclusion:** no formatting failure was introduced by Waitlist-only files or by the Phase 25 audit; pre-existing production formatting debt remains clearly separated and untouched.

### Comparison with Phase 24

| Check                    | Phase 24 result                                                         | Phase 25 result                                                         | Change                            |
| ------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------- |
| Prisma schema validation | Passed                                                                  | Passed                                                                  | Same                              |
| TypeScript typecheck     | Exit 0                                                                  | Exit 0                                                                  | Same                              |
| ESLint                   | Exit 0; 0 errors, 43 warnings                                           | Exit 0; 0 errors, 43 warnings                                           | Same                              |
| Build                    | Exit 0; Prisma generate + tsc                                           | Exit 0; Prisma generate + tsc                                           | Same                              |
| Full non-DB tests        | 262 passed / 11 skipped files; 1,733 passed / 41 skipped tests (39.39s) | 262 passed / 11 skipped files; 1,733 passed / 41 skipped tests (50.85s) | Same counts; timing variance only |
| Formatting               | 197 pre-existing production-baseline failures                           | 197 inherited production-baseline failures; 63/63 Waitlist-only pass    | Same debt; no new regression      |
| Database-gated tests     | 11 files / 41 tests skipped                                             | 11 files / 41 tests skipped; blocked by no disposable DB                | Still unverified                  |

### Review of the four Phase 24 production test-environment mocks

| File                                                                            | Change in integration workspace                                                                                                                       | Original test intent / assertions preserved                                                                                                        |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/booking.shiprocket-integration.test.ts`                                  | Added explicit test-only env mock value `SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR: "28"`; no other diff.                                           | Same 12 tests and 49 `expect(` calls as production original; only supplies deterministic non-secret config that previously came from local `.env`. |
| `tests/shiprocket-live-lifecycle-execute.test.ts`                               | Added explicit test-only env mock value `SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR: "28"`; no other diff.                                           | Same 12 tests and 38 `expect(` calls as production original; intent unchanged.                                                                     |
| `tests/shiprocket-first-live-lifecycle.test.ts`                                 | Test now saves/sets/restores both `SHIPROCKET_BOOKING_ENABLED` and `SHIPROCKET_ENABLED` so the preflight guard is deterministic without local `.env`. | Same 3 tests, 5 `expect(` calls, 3 assertion references as production original; guard assertion unchanged.                                         |
| `tests/shiprocket-controlled-first-live-stub-payment.gateway-isolation.test.ts` | Added test-only env mock value `PAYMENT_GATEWAY: "cashfree"`; no other diff.                                                                          | Same 9 tests, 24 `expect(` calls, 3 assertion references as production original; isolation assertion unchanged.                                    |

All four files passed in the full non-database suite. No assertions were removed, skipped, or weakened.

---

## F. Security and data integrity

### Static security and release-candidate findings

No new security regression or code defect was found in the static Phase 25 review, and no code fixes were required. Findings by audit area:

- **Authentication and authorization:** Waitlist admin routes apply `authenticate` and `requireRole("ADMIN")` at the router level before all registration/campaign/admin handlers (`src/modules/waitlist/waitlist.admin.routes.ts`). Public Waitlist routes expose only registration (`POST /waitlist`). Admin HTTP tests cover unauthenticated and non-ADMIN rejection. Production test-only routes remain gated to non-production.
- **Waitlist public endpoint abuse / email enumeration:** Public registration is mounted with IP rate limiting (10 attempts / 15 minutes) followed by request validation and normalized-email rate limiting (5 attempts / 15 minutes). Rate-limit errors are generic 429 responses. Duplicate normalized email returns a generic `200 ALREADY_REGISTERED` response without creating another registration, overwriting stored data, requeueing email, or echoing the original name/email; response-state visibility remains the previously accepted privacy tradeoff. The unique email database constraint is modeled, but the concurrent-race enforcement test is unexecuted because the database target is unavailable.
- **Rate-limit storage note:** Waitlist rate limits use the shared rate-limit middleware, which uses Redis when `REDIS_URL` is configured and otherwise falls back to an in-process memory store (per instance). For multi-instance production deployment, configure the Redis store or equivalent edge rate limiting so buckets are not split across processes. This is pre-existing middleware behavior, not a Phase 25 regression.
- **Worker ownership and stale claims / campaign duplicate delivery:** Static review confirms both confirmation and campaign repositories persist unique claim tokens, set lease timestamps, recover stale claims conditionally, and guard completion/retry/failure updates by persisted ownership tokens/conditional `updateMany` predicates. Unit/in-memory worker tests pass, including old-token and stale-worker scenarios. PostgreSQL atomicity and concurrent ownership tests remain skipped and therefore unverified in the real database.
- **Pricing manipulation, payment/refund consistency:** Waitlist pricing resolution is server-side, ignores client-supplied email/fee/promo fields, binds eligibility to persisted customer identity, preserves frozen quote snapshots, and uses recorded payment amounts for refunds. Unit/integration tests in the non-database suite pass for client-field rejection, cross-customer eligibility isolation, stale-quote reevaluation, frozen promotional snapshots, and refunds. Payment/refund PostgreSQL concurrency tests are skipped/unverified.
- **Provider webhook replay / provider audit / secret leakage:** Production provider webhook, audit/redaction, controlled-first-live, operator-finance isolation, and refund reconciliation code remains preserved and its non-database tests pass. The matched provider webhook PostgreSQL integration file (7 tests) is skipped, so replay/concurrency persistence remains unverified in PostgreSQL. Waitlist source static scan found no `console.log`/debug logging, no literal secrets, and no credential exposure; provider message/Resend errors are wrapped safely. Provider/Resend config checks only test presence of required keys.
- **PII leakage:** Duplicate-registration responses omit original name/email, Waitlist admin routes require ADMIN, Waitlist error messages are generic, and template rendering escapes recipient/admin content. No `.env` exists in the integration workspace and no credentials were copied or printed during Phase 25. Database-level PII constraint behavior remains unverified because DB tests are blocked.
- **Time-zone boundary defects:** `src/modules/waitlist/waitlist.constants.ts` stores UTC instants matching IST policy: inclusive cutoff `2026-12-31T18:29:59.999Z`, launch/promotion start `2026-12-31T18:30:00.000Z`, exclusive promotion end `2027-03-31T18:30:00.000Z`. Unit tests covering exact cutoff, launch, 31 March IST inclusive end, and 1 April IST exclusion pass. No timezone defect found.
- **Scheduled-job ownership:** Production scheduled-job/operational-polling lock code is unchanged from the production baseline; non-database lock tests pass. No real database coordination test was run in Phase 25.
- **Database constraint coverage:** The integrated Prisma schema models unique email, unique campaign key, composite unique campaign recipient (`campaignId`, `waitlistRegistrationId`), indexes, and foreign keys with explicit referential actions. Static migration objects cover these definitions, but actual PostgreSQL constraint/index/FK creation and enforcement remain unverified until the migration chain and database tests are approved and executed.
- **Production feature safety defaults:** No production feature flag or `.env` was enabled or modified. Source defaults are false for `OPERATIONAL_POLLING_ENABLED`, `REFUND_RECONCILIATION_ENABLED`, `WAITLIST_LAUNCH_ENABLED`, `WAITLIST_CONFIRMATION_EMAIL_WORKER_ENABLED`, `WAITLIST_CAMPAIGN_WORKER_ENABLED`, `SHIPROCKET_PRE_CONFIRM_TRACKING_POLL_ENABLED`, `SHIPROCKET_ENABLED`, `SHIPROCKET_BOOKING_ENABLED`, `SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED`, `SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED`, `CASHFREE_ENABLED`, `CASHFREE_WEBHOOK_ENABLED`, `TRACKING_WEBSOCKET_PUBLISH_ENABLED`, `ENABLE_MOCK_PROVIDER_ADAPTER`, and related launch/operational switches; `.env.example` also documents safe false values. Controlled-first-live is rejected in production by env validation. Provider-cost absorption remains disabled/fail-closed because customer name-rate booking defaults false and the absorption cap is optional/missing by default. No real provider booking, refund scheduler operation, campaign sending, or email delivery was enabled or executed.

### Residual security/data-integrity risks

- All PostgreSQL-level constraints, indexes, transactions, row locks, concurrent claim behavior, webhook idempotency, and payment/refund concurrency remain unverified because Stage E was blocked.
- Migration execution, resulting schema parity, and the campaign-content `NOT NULL` migration risk remain unverified because Stage D was blocked.
- Multi-instance Waitlist rate-limit buckets require a shared Redis/edge limit configuration if production runs more than one process and `REDIS_URL` is not configured.
- Pre-existing production formatting debt remains (197 files); no production code was mass-reformatted.
- Explicit duplicate-registration state visibility remains the existing accepted product/privacy tradeoff; no change was made.

---

## G. Remaining blockers

### Code blockers

- **None known** from the completed static audit, schema validation, typecheck, lint, build, and non-database test suite.

### Database blockers

- No genuinely disposable local PostgreSQL target has been verified. The system cluster and existing stopped containers are unverified and must not be used.
- The complete 35-migration chain has not been executed on a fresh empty database; actual tables, columns, enums, indexes, foreign keys, and schema parity remain unverified.
- 11 database integration test files / **41 tests** remain unexecuted and skipped; all PostgreSQL concurrency/transaction findings remain unverified.
- `20261216150000_add_launch_campaign_content` requires a preflight row check and an approved backfill/staged plan if `LaunchCampaign` could already contain rows; safe on a fresh empty table only.

### Configuration blockers

- Production database URLs, CORS origins, Redis/rate-limit infrastructure, Resend credentials, Shiprocket/Cashfree credentials, and deployment configuration were not accessed or changed; all production feature flags remain at safe defaults.
- For any future multi-instance Waitlist deployment, configure shared rate-limit storage (Redis or edge limiting) or explicitly accept per-process limits; confirm launch/worker/CORS/email configuration through the approved configuration process.
- No launch, worker, refund-scheduler, cost-absorption, controlled-first-live, or provider feature flags were enabled.

### Operational blockers

- No disposable database workflow/target has been approved; Stage C approval gate remains closed.
- No database backup/restore work has been started (outside this phase).
- No production operations, emails, campaigns, provider bookings, deployments, or migration runs were performed.
- Existing stopped Docker Postgres containers must not be reused without owner identity/ownership verification and explicit approval.

### Production migration blockers

- Production application status of the four Waitlist migrations (`20261216120000`–`20261216150000`) is unverified; no production migration was attempted or applied.
- A separate approved migration phase is required, including preflight verification of whether `LaunchCampaign` exists and contains rows before applying `20261216150000`; if non-empty, use a separately approved backfill/staged strategy rather than editing historical migration SQL silently.
- Historical production migrations, including the five production integration migrations and legacy destructive migrations 10/11, must not be re-applied or altered; their exact SQL preservation was verified.
- Existing production migration history must be confirmed through an approved process before any later migration execution.

### Deployment blockers

- Database validation is blocked; fresh migration execution, database integration tests, schema parity, and PostgreSQL concurrency checks are not complete. Production release-candidate database confidence is therefore **not established**.
- No deployment identity was verified; no environment variables were changed; no deployment, commit, push, merge, or staging occurred.
- Separate approved migration, configuration, deployment-identity, and operational verification phases remain required before deployment.

### Owner approvals

1. **Stage C approval (immediate next action):** approve creation and use of a new isolated local disposable Docker PostgreSQL target as described in section B (unique container name, local Postgres 16/17 image, loopback-only port, dedicated ephemeral volume, database `doot_pg_concurrency_test`, no production credentials), or provide an alternative verified disposable local target with identity/isolation evidence and explicit approval. No database creation/migration/testing will begin until this approval is received.
2. **Production migration planning:** approve the preflight and conditional backfill/staged strategy for `20261216150000_add_launch_campaign_content` if `LaunchCampaign` rows could exist; approve any later production migration execution in a separate phase.
3. **Formatting and test-mock review:** confirm acceptance of the retained production formatting debt (197 pre-existing files) and the four test-only deterministic env mocks documented in section E; no production code was reformatted.
4. **Final commits:** owner handles all commits personally; the original backend worktree still contains its pre-existing mixed staged/unstaged/untracked state and must not be blindly committed from its dirty index.
5. **Operational approvals (not enabled in this phase):** any future activation of Waitlist launch/workers/campaigns, refund reconciliation, controlled-first-live, provider-cost absorption, real provider booking, deployment identity, or shared rate-limit infrastructure.

---

## H. Git integrity

| Item                        | State                                                                                                                                                                                                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace                   | `/home/codedrill/dutt/backend-waitlist-integration-2027`                                                                                                                                                                                                                                                  |
| Branch                      | `waitlist-integration-2027`                                                                                                                                                                                                                                                                               |
| HEAD                        | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf`                                                                                                                                                                                                                                                                |
| Staged changes              | **0** — no staging performed                                                                                                                                                                                                                                                                              |
| Unstaged tracked changes    | **94**                                                                                                                                                                                                                                                                                                    |
| Untracked files             | **189** including this new Phase 25 report (188 before report creation)                                                                                                                                                                                                                                   |
| Staged-diff hash            | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty)                                                                                                                                                                                                                                |
| Phase 25 file modifications | Only this new report file `docs/backend-phase25-disposable-database-release-audit.md` was intentionally added; no source/test/configuration files were modified in Phase 25. Ignored build/dependency outputs (`dist/`, `node_modules/`) remain ignored; no `.env` or credentials exist in the workspace. |

Confirmed: no staging, commit, push, merge, rebase, reset, clean, or discard operation occurred. No deployment, production migration, real email, campaign start, or provider booking occurred.

---

## I. Original worktree integrity

Both original worktrees were inspected read-only before Phase 25 and rechecked after all Phase 25 commands. Their branch, HEAD, index/worktree counts, and status/diff fingerprints are unchanged:

| Repository                                          | Branch                 | HEAD                                       | Staged / Unstaged / Untracked | Status v1 fingerprint                                                        | Status v2 fingerprint                                                        | Staged diff fingerprint                                                      | Worktree diff fingerprint                                                    |
| --------------------------------------------------- | ---------------------- | ------------------------------------------ | ----------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `/home/codedrill/dutt/backend`                      | `p0-p3-completed`      | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `68 / 97 / 143` unchanged     | `a03399a901000b6632de0a77f45ef5dc2b44410cbd185492add61144aa451bb3` unchanged | `9c3742cdfdadc1b1acd2e51dd018388ca792740d1678c3a223ad687e40e84f4c` unchanged | `34934a00656176a3e017c430849a61215360d5b1b9fe542b2674c4b5defeead7` unchanged | `4ab004640203f7161596ccdf3e590529bbd7eb78845313d1f5a15ed677a659b0` unchanged |
| `/home/codedrill/dutt/backend-waitlist-launch-2027` | `waitlist-launch-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `0 / 16 / 63` unchanged       | `e25b7fa11d20fd0c318bf8a1c94024db2f4b3e3c853634b3ed364ae4bd7fc6db` unchanged | `1d89616a030bf41ff3c602f5ac5821dc278bb684ce442f53b53f1ed1c93c99bd` unchanged | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` unchanged | `d46ca893b15824369ee7ae0c8cc2fd1b8c6a6ce419735beefb3c6cf261fb685d` unchanged |

No existing repository file, Git index, branch, ref, or worktree metadata in either original worktree was modified. Read-only access was used only to inspect status/configuration and compare authoritative source hashes.
