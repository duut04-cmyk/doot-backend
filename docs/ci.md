# Backend CI

Workflow: `.github/workflows/ci.yml` (triggers on pushes to `release/waitlist-2027`, `workspace-waitlist-integration-2027`, `waitlist-integration-2027`; pull requests to `release/waitlist-2027`; and `workflow_dispatch` with optional pinned sibling SHAs).

## Jobs and required configuration

- **`migration-manifest`** verifies all **38** ordered migrations, migration-lock provider `postgresql`, and exact SHA-256 checksums. It runs before the other jobs.
- **`unit`** checks out Backend plus pinned Admin Panel and Customer Platform release commits, installs all three with `npm ci`, runs Prisma generate/validate, Backend typecheck, lint, build, full test suite, and the cross-application policy consistency test with skip detection.
  - Required workflow inputs/repository variables: `admin_panel_sha` or `WAITLIST_ADMIN_PANEL_SHA` and `customer_platform_sha` or `WAITLIST_CUSTOMER_PLATFORM_SHA` (40-char immutable SHAs).
  - Required repository secrets (unless repositories are public and checked out without token): `ADMIN_PANEL_REPO_TOKEN`, `CUSTOMER_PLATFORM_REPO_TOKEN`, scoped read-only to the respective repository.
  - Checkout uses `persist-credentials: false`; permissions are `contents: read`.
- **`postgres`** starts an ephemeral PostgreSQL 16 service (`doot_pg_concurrency_test`), installs Backend, runs `prisma generate`, `prisma migrate deploy`, `prisma migrate status`, verifies 38 migration rows/checksums, and runs `tests/waitlist.phase24.postgres.integration.test.ts` (including Phase 27 crash-recovery concurrency tests).
- **`audit`** runs `npm audit --omit=dev --audit-level=high` and `npm audit --audit-level=high`; both must pass with zero vulnerabilities under the Phase 26 dependency overrides.

## Customer Platform and Admin Panel sibling repositories

Backend tests import/inspect Admin Panel source and cross-application policy/contract files (for example `tests/waitlist.cross-application-policy-consistency.test.ts` and `admin-panel` source imports); the Backend checkout therefore expects sibling `admin-panel` and `customer-platform` directories at the workspace root. The workflow pins both sibling checkouts to immutable SHAs rather than a moving branch.

## Fork pull requests

Fork PRs do not receive repository secrets. Private sibling checkouts will fail closed rather than skip; use same-repository PRs or public sibling repositories with an approved credential strategy.

## Database test scope

The `postgres` job runs the Phase 24/27 waitlist integration suite against a fresh disposable PostgreSQL service. Other DB-gated suites in `backend/tests` (payment/auth/booking/provider concurrency) are not included in that step; expanding CI DB coverage requires separate owner approval and disposable database isolation.

## Artifacts/deployment

The workflow runs verification only; there are no deployment or production smoke jobs. Deployment requires explicit owner approval, release SHAs/artifacts, migration preflight/backup, and the Phase 27 operations runbook. Workflows remain uncommitted/unpushed in the local Phase 26/27 working tree until owner-approved release commits are created.
