# Phase 26 — Release-Readiness Baseline (Pre-Remediation)

**Date:** 2026-12-30
**Purpose:** Capture the repository, report, test, and dependency baseline before any Phase 26 changes.

## Repository baseline

| Repository          | Branch                                | HEAD                                       | Status entries (default / untracked-all) | Worktrees                                                                                   |
| ------------------- | ------------------------------------- | ------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| `backend`           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | 340 / 237 untracked                      | main + `backend-waitlist-integration-2027` + `backend-waitlist-launch-2027` (all `fbc5ffd`) |
| `customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | 121 / 67 untracked                       | main + `customer-platform-waitlist-launch-2027`                                             |
| `admin-panel`       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | 98 / 147 untracked                       | main + `admin-panel-waitlist-launch-2027`                                                   |

- All three repositories have substantial pre-existing staged/unstaged/untracked work from prior phases; no reset/clean/stash/discard is authorized.
- Backend index contains staged deletions/mismatches inherited from prior phases (including migration/index divergence); working-tree migrations are authoritative at 38 migrations after Phase 24.
- Remotes are configured; no push/commit is authorized in Phase 26.

## Verified baseline carried from Phase 24/25

- Backend: 270 files / 1832 tests passed; 7 files / 32 tests skipped; typecheck, lint, build, Prisma validate passed.
- Admin Panel: 58 files / 427 tests passed; typecheck, test typecheck, lint, build passed.
- Customer Platform: 59 files / 270 tests passed; typecheck, lint, build passed.
- Local disposable PostgreSQL `doot_pg_concurrency_test`: 38 migrations applied; Phase 24 PG integration 6/6 passed.
- Phase 25: two approved real Resend sends accepted with provider message IDs, duplicate protection verified, Admin email toggle persisted after refresh and re-enabled, local DB settings/audit persisted; user confirms both emails delivered.

## Existing reports reviewed

- `docs/phase23e-local-waitlist-end-to-end-acceptance-and-release-readiness-report.md`
- `backend/docs/phase23f1-backend-git-release-source-recovery-report.md`
- `backend/docs/phase23f2-migration-and-ci-release-integrity-report.md`
- `backend/docs/phase23f3a-owner-approval-release-manifest-and-remediation-plan.md`
- `backend/docs/phase23f3b-approved-release-remediation-and-candidate-build-report.md`
- `backend/docs/phase24-waitlist-architecture-simplification-report.md`
- `backend/docs/phase25-controlled-local-end-to-end-verification-report.md`

## Open baseline issues carried forward

- Phase 23E hydration/HMR P1 at `http://127.0.0.1:3000/waitlist` (localhost works; native GET fallback query-leak risk).
- Stale Customer `WaitlistNextSteps` queued/background copy and related tests.
- Stuck `SENDING` confirmation recovery gap, client/provider timeout alignment, delivery webhook/observability disabled, direct-delivery kill switch, Redis/distributed rate limits absent, Admin attempts denominator copy.
- Git/release baseline: no waitlist release commits; workflows unexecuted remotely; release allowlist/candidate gates from Phase 23F3B remain.
- Dependency audit baseline:
  - Backend: 4 high, 3 moderate (Prisma config chain `deepmerge-ts`, `effect`, `@prisma/config`, `prisma`; Swagger chain `glob`, `minimatch`, `swagger-jsdoc`).
  - Customer Platform: 0.
  - Admin Panel: 0.
- Production operational prerequisites (production domain/DNS/SPF/DKIM/DMARC, production env secrets, backup/PITR/restore rehearsal, monitoring/alerting/incident runbooks) remain unverified.
