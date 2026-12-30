# Phase 3C — PostgreSQL Development Database Readiness Audit

Audit date: 2026-12-18  
Repository: `/home/codedrill/dutt/backend`  
Branch (unchanged): `workspace-waitlist-integration-2027`

Scope: strictly read-only inspection of source configuration, environment-variable names and non-secret derived target properties, local PostgreSQL process/cluster metadata, test setup/teardown, outstanding PostgreSQL tests, migration SQL, and repository scripts. No source/config/migration file was modified, no `.env*` file was modified, no environment value/credential/connection string was printed, no database connection was made, no test was executed, no migration was run, no database or Docker container was created, and no PostgreSQL service was started or stopped. The only file created is this report.

## 1. Executive Verdict

**`DATABASE NOT VERIFIED — PROVISIONING OR OWNER APPROVAL REQUIRED`**

Verified facts:

- A system PostgreSQL 16 cluster (`16/main`) is online on loopback `127.0.0.1:5432`, owned by OS user `postgres`, using default paths `/var/lib/postgresql/16/main` and `/etc/postgresql/16/main/postgresql.conf`.
- No database inside that cluster was inspected or connected to. There is no evidence that any existing database there is dedicated to this repository, disposable, empty, or isolated from other important data. Its contents/ownership purpose are **unverified**.
- The repository's local `.env` contains the names `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, and `TEST_DIRECT_URL`, but derived non-secret URL inspection shows all four target non-loopback hosts matching remote/cloud-host indicators, none matches the required test database name, and `DATABASE_URL`/`DIRECT_URL` do not share normalized targets with `TEST_DATABASE_URL`/`TEST_DIRECT_URL`. No values, hosts, credentials, or connection strings were printed.
- Process environment at inspection time contained none of `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, or `TEST_DIRECT_URL`.
- The PostgreSQL test guard rejects non-loopback hosts and requires the database name to be exactly `doot_pg_concurrency_test`; therefore the repository `.env` targets are not valid targets for the 11 DB-gated suites.
- All **11 database-gated integration test files / 41 tests** remain outstanding. This includes **5 Waitlist files / 15 tests**. They were not run in this phase.
- No verified dedicated development/test database exists for safe execution. Provisioning or explicit owner approval with identity/isolation evidence is required before any migration or PostgreSQL integration test can run.

## 2. Prisma Database Configuration and Environment Loading

### Prisma datasource

`prisma/schema.prisma:5–10`:

- Provider: `postgresql`.
- `url = env("DATABASE_URL")` — runtime/pooled connection.
- `directUrl = env("DIRECT_URL")` — direct/migration connection bypassing the pooler.
- Migration lock provider: `postgresql` (`prisma/migrations/migration_lock.toml`).
- **35 migration directories** exist under `prisma/migrations/`, from `20260914043255_init_auth` through `20261216150000_add_launch_campaign_content`.

### Environment variables and loading behavior

- Central env validation: `src/config/env.ts:1–5` imports `dotenv` and calls `loadDotenv({ override: false })`. Existing process environment values take precedence over `.env`; otherwise `.env` values are loaded into the process when this module is imported.
- `DATABASE_URL` and `DIRECT_URL` are optional at ordinary startup (`src/config/env.ts:39–40`); server liveness can start without a live DB, but DB-backed routes/workers need a reachable Postgres target.
- `WAITLIST_LAUNCH_ENABLED` requires `DATABASE_URL` via env super-refinement (`src/config/env.ts:536–542`), and the launch gate also requires both Waitlist workers, Resend/sender config, and exact frontend/admin origins (`src/config/env.ts:536–605`).
- `.env.example` documents `DATABASE_URL` and `DIRECT_URL` (lines 15–20) with empty values. `TEST_DATABASE_URL`/`TEST_DIRECT_URL` are not documented in `.env.example`; the test helper defines the required `TEST_DATABASE_URL` contract in `tests/helpers/postgres-concurrency-test-database.ts`.
- Existing local `.env` (names only, values not read into the report):
  - Present relevant names: `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, `TEST_DIRECT_URL`.
  - Derived non-secret classification: all four use `postgresql` scheme; all four resolve to non-loopback hosts matching disallowed remote/cloud host indicators in the test guard; none has database name `doot_pg_concurrency_test`; `DATABASE_URL` and `TEST_DATABASE_URL` do not share the same normalized target; `DIRECT_URL` and `TEST_DIRECT_URL` do not share the same normalized target.
  - `WAITLIST_LAUNCH_ENABLED`, `WAITLIST_CONFIRMATION_EMAIL_WORKER_ENABLED`, and `WAITLIST_CAMPAIGN_WORKER_ENABLED` are absent from `.env` (source defaults remain false).
- **Implication:** the repository `.env` is not a safe local disposable test configuration. Any default Prisma CLI command that loads `.env` (for example migration tooling, if later approved) must not be assumed to target a test database. Do not run Prisma migrations or tests using these default target values.

### Test setup and guard behavior

- `vitest.config.ts:16–24` sets `NODE_ENV=test`, mock SMS defaults, and setup file `tests/setup.ts`; `tests/setup.ts:1–7` clears `DATABASE_URL` and `DIRECT_URL` only when `TEST_DATABASE_URL` is not present. It does not itself connect to a database.
- All 11 PostgreSQL integration suites import `tryPostgresConcurrencyTestDatabaseUrl` from `tests/helpers/postgres-concurrency-test-database.ts` and use `describePg = validatedTestDatabaseUrl ? describe : describe.skip`.
- Guard validation (`tests/helpers/postgres-concurrency-test-database.ts:6–97`):
  - Requires a parseable `TEST_DATABASE_URL` with `postgresql:`/`postgres:` scheme.
  - Rejects host substrings for cloud/managed providers: `supabase.co`, `amazonaws.com`, `rds.amazonaws.com`, `neon.tech`, `render.com`, `herokuapp.com`.
  - Allows only exact hosts `localhost`, `127.0.0.1`, `::1`.
  - Requires database name exactly `doot_pg_concurrency_test`.
  - `try...` catches invalid URLs/guards and returns `undefined`, causing suites to self-skip rather than connect.
  - The guard does **not** verify port, username, credentials, database age/ownership, emptiness, or isolation from other applications. It is a safe-target gate only, not proof of disposability.
- `tests/shiprocket-provider-webhook.matched.prisma.integration.test.ts:17–38` additionally checks the `doot_pg_concurrency_test` name in hoisted test setup before applying the same guard.
- No test invokes migrations, schema resets, `TRUNCATE`, or `DROP`; tests assume an already-provisioned, already-migrated schema on the guarded target.

## 3. Local PostgreSQL Services and Whether a Safe Development Database Exists

### Verified local service facts (no connection made)

| Check               | Observed fact                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL process  | `/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main -c config_file=/etc/postgresql/16/main/postgresql.conf`, OS user/group `postgres`, started during the current environment session |
| Cluster metadata    | `pg_lsclusters`: version `16`, cluster `main`, port `5432`, status `online`, owner `postgres`, data directory `/var/lib/postgresql/16/main`, log `/var/log/postgresql/postgresql-16-main.log`         |
| Listening socket    | TCP listener on `127.0.0.1:5432`                                                                                                                                                                      |
| Configuration paths | Default system cluster config under `/etc/postgresql/16/main`; `port = 5432`, localhost config comments/defaults                                                                                      |

### Verification classification

| Candidate target                                                | Classification                         | Reason                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System PostgreSQL cluster `16/main` on `127.0.0.1:5432`         | **UNVERIFIED — NOT APPROVED**          | Running and OS-owned by `postgres`, but no database inside was inspected; no evidence that `doot_pg_concurrency_test` exists, is empty, is disposable, or is isolated from other important data. Local loopback host alone is explicitly insufficient proof of safety. |
| Repository `.env` `DATABASE_URL`/`DIRECT_URL` targets           | **UNVERIFIED / REMOTE — NOT APPROVED** | Non-loopback cloud-host indicators; exact environment values not inspected/printed; must not be used for tests or migrations.                                                                                                                                          |
| Repository `.env` `TEST_DATABASE_URL`/`TEST_DIRECT_URL` targets | **NOT ELIGIBLE FOR GUARDED TESTS**     | Non-loopback cloud-host indicators and database name does not match required `doot_pg_concurrency_test`; guard rejects them; exact values not inspected/printed.                                                                                                       |
| Process environment target variables                            | **NOT SET**                            | None of `DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, `TEST_DIRECT_URL` was present in the process environment during inspection.                                                                                                                                 |
| Verified dedicated development/test database                    | **NONE VERIFIED**                      | No owner-provided identity/isolation evidence, no verified empty disposable target, and this phase prohibited creation/connection.                                                                                                                                     |

**Conclusion:** there is a running system PostgreSQL service, but **no verified safe dedicated development/test database**. The system cluster must not be assumed usable or reused for these tests without explicit owner approval and identity/isolation verification.

## 4. Test Isolation, Teardown, and Potential Side Effects

The 11 database-gated suites do not wrap tests in a rollback transaction and do not reset/truncate the schema. They commit rows to `TEST_DATABASE_URL` and clean up with Prisma `deleteMany`. Therefore the target database must be genuinely exclusive to these tests.

### Waitlist tests (5 files / 15 tests)

All five require the target schema already migrated. Each uses random UUID/email identifiers and cleans up tracked records in `afterEach`; none performs global deletes, `TRUNCATE`, schema reset, or migrations.

| File                                                                   | Tests | Setup/teardown behavior                                                                                                          | Scope risk                                                                            |
| ---------------------------------------------------------------------- | ----: | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `tests/waitlist.registration.postgres.integration.test.ts`             |     1 | `afterEach` deletes `LaunchCampaignRecipient` and `WaitlistRegistration` where `email` is in the test-created random email list. | Scoped to random test emails; still commits rows until cleanup.                       |
| `tests/waitlist.confirmation-email.postgres.integration.test.ts`       |     3 | `afterEach` deletes campaign recipients and waitlist registrations by test-created random emails.                                | Scoped to random test emails; commits claim/token state changes until cleanup.        |
| `tests/waitlist.confirmation-email-retry.postgres.integration.test.ts` |     4 | `afterEach` deletes campaign recipients and waitlist registrations by test-created random emails; resets mock hook state.        | Scoped to random test emails; commits retry/claim races until cleanup.                |
| `tests/waitlist.readiness.postgres.integration.test.ts`                |     2 | `afterEach` deletes tracked campaign IDs, test-created emails, and tracked user IDs.                                             | Scoped to tracked random IDs/emails; creates campaign recipients and campaigns.       |
| `tests/waitlist.campaign.postgres.integration.test.ts`                 |     5 | `afterEach` deletes tracked campaign IDs (cascade recipients), test-created registration emails, and tracked user IDs.           | Scoped to tracked random IDs/emails; commits concurrent campaign state until cleanup. |

### Other database-gated tests (6 files / 26 tests)

| File                                                                   | Tests | Setup/teardown behavior                                                                                                                                                                                                                                                        | Scope risk / prerequisite                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth.refresh-coordination.postgres.integration.test.ts`         |     6 | `beforeEach` runs **global** `deleteMany()` on `RefreshRotation`, `RefreshToken`, `RefreshSession`, and `User` (all rows, no `where`).                                                                                                                                         | **Highest risk:** deletes all users and auth token/session rows in the target database before every test. Safe only on a completely isolated disposable database. Requires auth/refresh tables from the full migration chain.                 |
| `tests/booking-provider-cost-admin.queue.prisma.integration.test.ts`   |     4 | `beforeAll` creates a random customer and seven deliveries/bookings/cancellation/tracking fixture rows with random IDs; `afterAll` deletes tracked cancellation/tracking/provider-booking/delivery/user IDs.                                                                   | Scoped cleanup by tracked IDs; commits fixture rows during suite; requires provider-cost/booking columns from baseline migrations (partial chain).                                                                                            |
| `tests/payment.postgres-concurrency.integration.test.ts`               |     5 | `beforeEach` creates a random user/delivery/payment fixture; `afterEach` deletes refunds/ledger entries/payment attempts/payment/delivery/user by tracked IDs. Uses real Prisma transactions/locks within tests; no rollback wrapper around whole suite.                       | Scoped cleanup to created IDs; commits rows during tests. Requires payments/refunds/ledger schema from baseline migrations.                                                                                                                   |
| `tests/shiprocket-auth.postgres-concurrency.integration.test.ts`       |     3 | `beforeAll` creates a random provider; `beforeEach` deletes auth tokens for that provider ID; `afterAll` deletes provider tokens/provider by tracked ID.                                                                                                                       | Scoped cleanup; commits provider/token rows; requires provider auth token schema.                                                                                                                                                             |
| `tests/shiprocket-delivery-link.prisma.integration.test.ts`            |     1 | Creates random user/delivery/booking with fixed AWB metadata; `afterAll` deletes booking/delivery/user by tracked IDs.                                                                                                                                                         | Scoped cleanup by generated IDs, but fixed AWB/order values could be ambiguous on a shared database; dedicated isolated DB required. Requires provider booking/delivery schema.                                                               |
| `tests/shiprocket-provider-webhook.matched.prisma.integration.test.ts` |     7 | Creates random user/provider, four deliveries/bookings with fixed test AWBs/order IDs; `afterAll` deletes tracking points by delivery IDs, webhook events by fixed test provider delivery/AWB values, provider bookings by IDs, deliveries by IDs, provider by ID, user by ID. | Cleanup uses fixed AWB values for webhook event deletion and fixed order/AWB fixtures; **must only run on an isolated disposable DB** to avoid collision or unintended event cleanup. Requires full relevant webhook/provider/booking schema. |

### Test-execution safety findings

- **No transactions wrapping tests for rollback:** committed inserts/updates/deletes hit the target DB before `afterEach`/`afterAll` cleanup.
- **No `TRUNCATE`/schema reset/migrations in test code:** all tests expect a pre-migrated schema.
- **Global deletion hazard:** `auth.refresh-coordination.postgres.integration.test.ts` deletes all `User` and refresh token/session/rotation rows before every test. It **must never** run against a shared development database, staging target, system cluster with useful data, or any production-adjacent database.
- **Fixed fixture identifiers:** some Shiprocket tests use fixed AWBs/order-like values; running them on a shared database could interact with unrelated records.
- **Parallelism hazard:** running multiple DB test files in parallel against the same database could conflict, especially because the auth suite deletes all users while other suites create users. After approval, run the database suites serially/single-worker.

### Destructive helper script warning (not part of tests)

`package.json` contains `db:reset-data` → `scripts/reset-database-data.ts`, which deletes application data across a listed set of models (`scripts/reset-database-data.lib.ts:30–73, 199–310`), resets `delivery_reference_seq`, and optionally seeds an admin. It requires `ALLOW_DATABASE_DATA_RESET=true` and rejects `NODE_ENV=production` (`scripts/reset-database-data.lib.ts:75–87`). It uses `env.DATABASE_URL`, prints safe target identification, and is **destructive**; it was not run and must never be run against non-disposable/shared targets. No `migrate` npm script exists; migrations are Prisma CLI/external workflow steps.

## 5. Outstanding PostgreSQL Integration Test Inventory and Migration Prerequisites

Total outstanding: **11 files / 41 tests**, matching prior Phase 25/26 recorded skip counts. No PostgreSQL integration test was run in Phase 3C.

### Waitlist-focused DB integration files (5 files / 15 tests)

| File                                                                   | Test count | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                           | Waitlist-specific migration prerequisite (baseline chain also required)                                                                                                                               |
| ---------------------------------------------------------------------- | ---------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/waitlist.registration.postgres.integration.test.ts`             |          1 | Concurrent duplicate normalized-email submissions: exactly one `REGISTERED` registration (`201`), all others `ALREADY_REGISTERED` (`200`, `NOT_QUEUED`), one persisted row with `status=REGISTERED`, `eligibilityStatus=ELIGIBLE`, `confirmationEmailStatus=PENDING`, one pending confirmation queue row. Covers registration persistence, duplicate email handling, eligibility persistence, and concurrency at the registration layer. | `20261216120000_add_waitlist_launch_2027` (enums, `WaitlistRegistration`, unique email, status/eligibility/email fields, FKs). Full 35-migration chain is the standard integrated schema requirement. |
| `tests/waitlist.confirmation-email.postgres.integration.test.ts`       |          3 | Concurrent claim ownership for a pending registration; concurrent stale-recovery cleanup and token clearing; old claim token cannot mutate a reclaimed registration.                                                                                                                                                                                                                                                                     | `20261216120000` + `20261216130000` (provider message ID used by mark-sent) + `20261216140000` (confirmation claim token).                                                                            |
| `tests/waitlist.confirmation-email-retry.postgres.integration.test.ts` |          4 | Atomic requeue of FAILED registration, actual persisted PENDING/SENDING race state, concurrent retry only one winner/409 loser, and no mutation of SENT/PENDING/SENDING rows.                                                                                                                                                                                                                                                            | `20261216120000` + `20261216130000` + `20261216140000` (retry clears provider message ID, claim token, attempts/status).                                                                              |
| `tests/waitlist.readiness.postgres.integration.test.ts`                |          2 | Oldest pending confirmation/campaign queue ordering by creation time independent of retry schedule; empty pending-age fields.                                                                                                                                                                                                                                                                                                            | `20261216120000` + `20261216150000` (creates `LaunchCampaign` with `subject`/`body` fields in test fixtures); integrated schema requires all four Waitlist migrations.                                |
| `tests/waitlist.campaign.postgres.integration.test.ts`                 |          5 | Concurrent prelaunch campaign starts rejected with no mutation; concurrent start snapshots eligible recipients exactly once; exact launch-boundary start/replay accurate counts; concurrent retry of FAILED recipients without resending SENT; concurrent claims/old tokens cannot mutate reclaimed rows. Covers campaign persistence, eligible audience snapshot behavior, retry, and concurrency.                                      | `20261216120000` + `20261216150000` (campaign content columns are required by Prisma model/test fixtures); integrated schema requires all four Waitlist migrations.                                   |

### Other outstanding DB integration files (6 files / 26 tests)

| File                                                                   | Test count | Coverage summary                                                                                                                               |
| ---------------------------------------------------------------------- | ---------: | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth.refresh-coordination.postgres.integration.test.ts`         |          6 | Concurrent admin refresh rotation/logout coordination, replay/revocation, lost-response recovery, failed rotation rollback on real PostgreSQL. |
| `tests/booking-provider-cost-admin.queue.prisma.integration.test.ts`   |          4 | Provider-cost review queue eligibility/filtering/pagination/mapping with real Prisma fixture rows.                                             |
| `tests/payment.postgres-concurrency.integration.test.ts`               |          5 | Concurrent refund idempotency/reservations/finalization, payment row locking and transaction commit behavior.                                  |
| `tests/shiprocket-auth.postgres-concurrency.integration.test.ts`       |          3 | Provider auth token lease ownership, wrong-lease rejection, advisory lock serialization.                                                       |
| `tests/shiprocket-delivery-link.prisma.integration.test.ts`            |          1 | Resolves booked Shiprocket delivery by stored AWB metadata.                                                                                    |
| `tests/shiprocket-provider-webhook.matched.prisma.integration.test.ts` |          7 | Matched webhook persistence/dedup/scan cases, unmatched/unauthorized responses, RTO and OTP-pending lifecycle safety.                          |

Note: `tests/postgres-concurrency-test-database.test.ts` (7 tests) is a non-database unit-test suite for the URL guard itself and passed in prior non-DB runs; it is not one of the 11 DB-gated integration files and does not connect to PostgreSQL.

### Coverage gaps within Waitlist DB tests

- **Registration cutoff enforcement** and **eligibility calculation boundaries** are covered by existing mock/HTTP/unit tests, not by a dedicated real-PostgreSQL integration test in the 15 Waitlist DB tests. No PostgreSQL claim is made for those boundary rules.
- **Confirmation-email eligibility-aware content** is covered by non-DB template/worker tests from Phase 3B; no real Resend delivery test exists.

## 6. Migration Safety Review

### Waitlist migration ordering and effects

| Order | Migration                                                                                      | SQL effect                                                                                                                                                                                                                                                                                                                                                                                                               | Safety / compatibility notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----: | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    32 | `prisma/migrations/20261216120000_add_waitlist_launch_2027/migration.sql`                      | Creates 4 enums (`WaitlistRegistrationStatus`, `WaitlistEligibilityStatus`, `WaitlistEmailDeliveryStatus`, `LaunchCampaignStatus`), 3 tables (`WaitlistRegistration`, `LaunchCampaign`, `LaunchCampaignRecipient`), unique/indexes, and FKs to existing `User` and between new tables. Includes unique `WaitlistRegistration.email`, unique `LaunchCampaign.campaignKey`, unique `(campaignId, waitlistRegistrationId)`. | No drops/truncates/renames. Depends on baseline `User` table existing; must follow all prior migrations. Safe on fresh empty schema.                                                                                                                                                                                                                                                                                                                                                                                                            |
|    33 | `prisma/migrations/20261216130000_add_waitlist_confirmation_provider_message_id/migration.sql` | Adds nullable `WaitlistRegistration.confirmationEmailProviderMessageId TEXT`.                                                                                                                                                                                                                                                                                                                                            | Safe nullable column add if base migration already applied; depends on order after migration 32.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|    34 | `prisma/migrations/20261216140000_add_waitlist_confirmation_claim_token/migration.sql`         | Adds nullable `WaitlistRegistration.confirmationEmailClaimToken TEXT`.                                                                                                                                                                                                                                                                                                                                                   | Safe nullable column add; depends on order after migration 32.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|    35 | `prisma/migrations/20261216150000_add_launch_campaign_content/migration.sql`                   | Adds `LaunchCampaign.body TEXT NOT NULL` and `LaunchCampaign.subject TEXT NOT NULL` **without defaults**.                                                                                                                                                                                                                                                                                                                | Depends on `LaunchCampaign` from migration 32. Safe on a fresh empty table (the normal fresh 35-migration chain creates `LaunchCampaign` in migration 32 with zero rows, then immediately adds columns in migration 35). **Risky if migration 32 was already applied in an environment that now has `LaunchCampaign` rows without these columns:** PostgreSQL will reject adding `NOT NULL` columns without defaults to non-empty data unless an approved backfill/staged strategy is used. Do not modify historical migration SQL for testing. |

### Production compatibility and data impact

- The four Waitlist migrations contain no `DROP`, `TRUNCATE`, `DELETE`, rename, or destructive rewrite statements. They only create new Waitlist/campaign objects and add nullable/non-null columns to those newly introduced tables.
- They do not alter existing pre-Waitlist production tables except adding FKs from new `LaunchCampaign` to existing `User`, so applying them on a chain where prior migrations exist does not erase existing production data. However, migration 35 can fail on a non-empty `LaunchCampaign` table as above.
- Static chain facts do **not** establish production migration state. The production application status/history of these four migrations remains unverified; no production connection was made.
- Historical production migrations include earlier legacy drops in migrations 10/11 and integration migrations; they must not be re-applied blindly to an existing production database. A fresh disposable test database must apply the full 35-migration chain from empty.
- Before any future production application of migration 35, an approved preflight must determine whether `LaunchCampaign` rows already exist; if so, use a separately approved backfill/staged approach.

## 7. Safe Testing Plan and Authorization Requirements

Because **no dedicated development/test database is currently verified**, the safest next step is owner-approved provisioning/verification, not test execution.

### Option A (recommended): provision a new isolated disposable local PostgreSQL test target

Requires explicit owner approval; **do not create anything until approved**. A safe target should be:

- A separate local PostgreSQL cluster/instance (for example, a new uniquely named disposable container or separate cluster) reachable only on loopback, with a unique loopback port to avoid confusion with the existing system cluster `16/main` on 5432.
- Dedicated uniquely named database **`doot_pg_concurrency_test`** (required by the test guard), owned solely for these tests.
- Empty/newly initialized with no production/shared data, no production credentials, no shared application connections, and a dedicated ephemeral volume/data directory.
- Explicitly approved for destructive test cleanup, including the auth suite's `deleteMany()` of all users/tokens.

### Option B: owner identifies an existing local target

The owner must provide explicit identity and isolation evidence for an existing target (host, loopback-only access, PostgreSQL version, unique port/instance, database name, owner, emptiness/disposability, no production/shared use, isolation from unrelated data), and explicitly approve its use. The discovered system cluster `16/main` and any pre-existing containers are **unverified** and must not be assumed safe merely because they are localhost or stopped.

### Checks required before authorizing any migration/test execution

1. **Owner approval and target identity:** record which exact local instance/port/data directory/database is approved and confirm it is dedicated/disposable and isolated from production and other important databases.
2. **Environment isolation:** keep the existing repository `.env` database targets untouched and do not let default `.env` loading direct migration/test commands to the remote/cloud-indicated targets. Supply explicitly verified test-target variables (`TEST_DATABASE_URL`, and explicit `DATABASE_URL`/`DIRECT_URL` overrides for any approved Prisma migration command) only in the approved execution environment. Never print credentials or connection strings.
3. **Guard acceptance:** verify `TEST_DATABASE_URL` passes the guard: scheme postgres/postgresql, host loopback allowed list, exact database name `doot_pg_concurrency_test`. Confirm no other clients/apps use that database.
4. **Fresh migration validation (separate approved step):** run the 35-migration chain only against the verified empty disposable target, explicitly verifying the target before execution. Verify migration 35 is safe on the fresh empty `LaunchCampaign` table; if testing an already-migrated target with rows instead, perform row-count preflight/backfill review first. Confirm schema parity and no unintended target connection.
5. **Serial test execution:** run the 5 Waitlist DB files / 15 tests first, then the remaining 6 DB files / 26 tests if desired, **serially/single-worker** on the isolated DB. Do not run the auth suite against any shared database; do not run DB suites concurrently.
6. **Do not run `db:reset-data`** or any destructive helper script unless separately authorized against a verified disposable target.
7. **Record actual results:** capture pass/fail/skip counts and cleanup outcome; no PostgreSQL integration pass should be claimed until actually executed in the approved target.

Until these conditions are met, database testing remains unverified and should not be run.

## 8. Verified Facts vs Assumptions / Unverified Items

### Verified in this phase

- Prisma datasource and migration layout (35 migrations; four Waitlist migrations and exact SQL/order).
- Test guard implementation, 11 DB-gated files / 41 tests counts, Waitlist subset 5 files / 15 tests, test teardown patterns, and destructive script guard.
- Local system cluster process/cluster metadata: PostgreSQL 16 `main` online at `127.0.0.1:5432`, owner `postgres`, default paths.
- `.env` key presence and safe derived target classifications (non-loopback cloud-indicator targets; not required test DB name; no values printed).
- No process-env DB URLs were set at inspection time.

### Assumptions / unverified items (not assumed safe)

- Actual database contents, owners, roles, and existing databases inside the local `16/main` cluster.
- Whether `doot_pg_concurrency_test` exists anywhere or is empty/isolated.
- Whether local `.env` remote targets are production, staging, or development, and their ownership/data sensitivity.
- Production migration application history/status and `LaunchCampaign` row count.
- Actual outcome of running migrations or any of the 41 PostgreSQL integration tests.
- Actual Resend delivery/worker readiness (out of scope for this database audit).

## 9. Workspace and Prohibited-Action Confirmation

- Only this report file was created: `docs/phase3c-postgresql-development-database-readiness-report.md`.
- No source code, tests, migrations, configuration, or `.env*` files were modified; no credentials/secrets were printed.
- No Git branch switch, staging, commit, push, merge, rebase, reset, clean, or stash operation occurred; all pre-existing staged, unstaged, and untracked work was preserved.
- No Docker creation/startup, database creation/deletion, PostgreSQL service start/stop/restart, database connection, writes, migrations, email sends, or deployment occurred.
- No PostgreSQL integration tests were executed; no claim of PostgreSQL test pass is made.
