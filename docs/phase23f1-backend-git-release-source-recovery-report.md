# Phase 23F1 — Backend Git Release-Source Recovery and Branch Preparation Report

**Date:** 2026-12-29  
**Repository:** `/home/codedrill/dutt/backend`  
**Remote:** `origin git@github.com:duut04-cmyk/doot-backend.git`  
**Scope:** Strictly read-only inventory, comparison, and release-source planning. No stage/unstage, commit, push, merge, rebase, reset, cleanup, worktree, source, migration, or environment modifications were performed. Only this report file was created.

**Final verdict:** **AUTHORITATIVE RELEASE SOURCE IDENTIFIED — OWNER APPROVAL REQUIRED**

---

## 1. Branch inventory

### Current branch and HEAD

- Current branch: `workspace-waitlist-integration-2027`
- HEAD: `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf`
- HEAD subject: `fix(backend): harden API validation, rate limiting, and operational polling` (2026-12-16 18:12:03 +0530)

### Candidate branch refs

All three candidate branch refs currently point to the same commit `fbc5ffd`:

| Branch                                | Commit                                     | Worktree                                                 | Status count (default / `-uall`) |
| ------------------------------------- | ------------------------------------------ | -------------------------------------------------------- | -------------------------------: |
| `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `/home/codedrill/dutt/backend`                           |                    **350 / 395** |
| `waitlist-integration-2027`           | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `/home/codedrill/dutt/backend-waitlist-integration-2027` |                    **259 / 286** |
| `waitlist-launch-2027`                | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `/home/codedrill/dutt/backend-waitlist-launch-2027`      |                      **52 / 79** |

**Critical observation:** branch name/commit equality does **not** identify the release source. All candidate branches point to the same pre-waitlist commit `fbc5ffd`; the complete implementation exists as uncommitted/untracked work in the main worktree only.

### Other local branches

- `p0-p3-completed`: `fbc5ffd` (same HEAD commit)
- `master`: `d0d2bd2` — `backend flow of authentication and delivery is completed` (tracks `origin/master`, behind 49)
- `develop`: `a4848ac` — `feat(admin): prepare v1 admin API`
- `integration`: `5864426` — `resolve the authentication issue`
- `admin-panel`: `d189e53` — `admin-panel complete for release v1`
- `database`: `4afac43` — `fix payment and refund concurrency safety`
- `shiprocket`: `5f6a063` — `remove the necessary files and folder`

### Branch tracking/reflog state

- Active branch `workspace-waitlist-integration-2027` has **no upstream tracking branch**.
- `waitlist-integration-2027` and `waitlist-launch-2027` have **no upstream tracking branch**.
- Only `master` has explicit tracking (`origin/master`); `develop` has a VS Code merge-base config pointing to `origin/master`.
- Recent shared commit history on candidate branches:
  - `fbc5ffd` fix(backend): harden API validation, rate limiting, and operational polling
  - `035777f` fix(backend): harden authentication and coordinate session refresh
  - `eff7f75` fix(backend): handle booking and payment idempotency conflicts
  - `637b979` feat(backend): add P0-P2 coordination schemas and configuration
  - `5864426` resolve the authentication issue

---

## 2. Worktree inventory

Registered Backend worktrees (`git worktree list --porcelain`):

| Worktree path                                            | Checked-out branch                    | HEAD      | Worktree content assessment                                                                                                                                                         |
| -------------------------------------------------------- | ------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/home/codedrill/dutt/backend`                           | `workspace-waitlist-integration-2027` | `fbc5ffd` | **Authoritative complete implementation** — 36 waitlist modules, 43 waitlist test files, 37 migration SQL files, direct Resend service present.                                     |
| `/home/codedrill/dutt/backend-waitlist-integration-2027` | `waitlist-integration-2027`           | `fbc5ffd` | Divergent/incomplete older implementation — 28 waitlist modules, 25 waitlist test files, 35 migration SQL files, no `waitlist.direct-email.service.ts`.                             |
| `/home/codedrill/dutt/backend-waitlist-launch-2027`      | `waitlist-launch-2027`                | `fbc5ffd` | Divergent/incomplete older launch candidate — 28 waitlist modules, 25 waitlist test files, 30 migration SQL files, no direct delivery service and no `20261228120000...` migration. |

### Related repository worktrees (cross-repository context)

| Repository | Main worktree branch/HEAD | Status count | Other worktree branch/HEAD | Status count | Observation |
|---|---|---|---:|---|---:|---|
| Customer Platform | `waitlist-integration-2027` / `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | 120 / 145 | `waitlist-launch-2027` / `4fcef5b36018445c47834f55f83f342e894b5125` | 1 / 1 | Main Customer worktree contains the Phase 23C/23D/E direct-delivery UI and contracts; launch worktree is older/divergent. |
| Admin Panel | `waitlist-integration-2027` / `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | 97 / 210 | `waitlist-launch-2027` / `fcc3c9b242ae223dbda9e9286998d202fdef93b5` | 0 / 0 | Main Admin worktree contains updated direct-delivery readiness panel/status; launch worktree is clean but lacks `WaitlistWorkerReadinessPanel.tsx` (older incomplete waitlist implementation). |

No worktrees were created, removed, moved, or modified during Phase 23F1.

---

## 3. Remote branch inventory

Existing local remote-tracking refs for `origin`:

| Remote ref               | Commit    | Relationship to release source                          |
| ------------------------ | --------- | ------------------------------------------------------- |
| `origin/master`          | `f993135` | Remote master merge history; no waitlist implementation |
| `origin/develop`         | `053a5ba` | Development merge history; no waitlist implementation   |
| `origin/integration`     | `5864426` | Older integration head; no waitlist implementation      |
| `origin/admin-panel`     | `d189e53` | Older Admin backend branch; no waitlist implementation  |
| `origin/database`        | `4afac43` | Older database branch; no waitlist implementation       |
| `origin/p0-p3-completed` | `fbc5ffd` | Same pre-waitlist commit as current candidate branches  |

Remote tracking status for candidates:

- `origin/workspace-waitlist-integration-2027`: **absent**
- `origin/waitlist-integration-2027`: **absent**
- `origin/waitlist-launch-2027`: **absent**

`refs/remotes/origin/HEAD` is not set in the local repository; `origin/master` is the primary existing remote branch and merge-history line, but no explicit default branch configuration was available locally. No `git fetch`/remote network operation was performed in this read-only phase; remote inventory is based on existing local remote-tracking refs and `git remote -v`.

No waitlist release branch exists on the remote.

---

## 4. Git status comparison

### Backend worktree comparison

| Worktree                                                 | Staged (`--cached`)    | Unstaged (`git diff`) | Untracked (`--untracked-files=all`) | Total rows (default/`-uall`) |
| -------------------------------------------------------- | ---------------------- | --------------------: | ----------------------------------: | ---------------------------: |
| `/home/codedrill/dutt/backend`                           | 10 `A`, 18 `D`, 40 `M` |               109 `M` |                                 251 |                    350 / 395 |
| `/home/codedrill/dutt/backend-waitlist-integration-2027` | none                   |                95 `M` |                                 191 |                    259 / 286 |
| `/home/codedrill/dutt/backend-waitlist-launch-2027`      | none                   |                16 `M` |                                  63 |                      52 / 79 |

Main worktree status summary:

- All 36 waitlist module source files and 43 waitlist test files are **untracked (`??`)** in the main worktree; only 93 waitlist-related untracked paths exist including docs/helpers/migrations/scripts/templates.
- `src/server.ts`, `src/app.ts`, `src/config/env.ts`, `src/routes/index.ts`, `src/core/middleware/waitlist-rate-limits.ts`, templates, migrations, and waitlist tests contain the validated Phase 23C–23E implementation.
- Main worktree also has unrelated/uncommitted Shiprocket/provider/finance/auth work; release file allowlist must be owner-approved and must not blindly include every untracked file (including local reports/artifacts).

### Customer/Admin status

- Customer main: `waitlist-integration-2027` @ `96b3d96`, status `120/145`; waitlist form/core files present.
- Customer launch worktree: `waitlist-launch-2027` @ `4fcef5b`, status `1/1`; older/divergent.
- Admin main: `waitlist-integration-2027` @ `e99fe3e`, status `97/210`; updated waitlist readiness/status UI present.
- Admin launch worktree: `waitlist-launch-2027` @ `fcc3c9b`, status `0/0`; clean but lacks newer `WaitlistWorkerReadinessPanel.tsx` and is not authoritative for Phase 23C–23E direct-delivery UI.

No repository state was changed by Phase 23F1.

---

## 5. Staged deletion analysis

Main worktree has **18 staged deletions** (`D` in `git diff --cached --name-status`):

- 6 migration files:
  - `prisma/migrations/20261123120000_refund_reconciliation_audit/migration.sql`
  - `prisma/migrations/20261124120000_refresh_token_rotation/migration.sql`
  - `prisma/migrations/20261125120000_operational_polling_claim/migration.sql`
  - `prisma/migrations/20261126120000_refund_reconciliation_scheduler/migration.sql`
  - `prisma/migrations/20261127120000_cancellation_active_unique/migration.sql`
  - `prisma/migrations/20261215120000_refresh_session_coordination/migration.sql`
- 1 source file: `src/modules/tracking/tracking.schema.ts`
- 11 tests: admin-panel session/BFF/security tests, auth refresh tests, operational polling/pagination/rate-limit/reporting tests.

Fresh verification:

- All **18 staged-deleted paths exist in the worktree**.
- All **18 are byte-identical to their corresponding blob in `HEAD`** (`git hash-object path == git rev-parse HEAD:path`); 0 differ.
- These are therefore stale index deletions, not intentional removal of files from the release tree. Committing the current index would delete files that are still present and intended in the worktree.
- Separately, index has **10 staged additions** (including 2 migrations and 7 provider/finance source/tests) and **40 staged modifications**; worktree also has 109 unstaged modifications and 251 untracked files. The index is not a safe representation of the current validated worktree.

**Conclusion:** do not commit current index, do not reset/clean/discard worktree, and do not use `git checkout -f`/`git restore --worktree`. A fresh release tree must be constructed from a reviewed worktree allowlist using a temporary index (safe commands in Section 11) after preserving the current index/worktree state.

---

## 6. Waitlist source completeness

### Authoritative main worktree (`/home/codedrill/dutt/backend`)

Verified components for Phase 23C–23E implementation:

- **36 waitlist module files** including:
  - `waitlist.direct-email.service.ts` (direct Resend orchestration; present only in main worktree)
  - `waitlist.service.ts` / `waitlist.controller.ts` / `waitlist.routes.ts` / `waitlist.schema.ts`
  - `waitlist.registration.repository.ts` (registration persistence, direct claim, duplicate/unique handling, retries/audit)
  - `waitlist.confirmation-email.failures.ts`, `.policy.ts`, `.worker.ts` (legacy retained; not runtime)
  - `waitlist.admin.controller/service/repository/routes/schema/swagger.ts`
  - `waitlist.campaign.controller/service/repository/worker.ts`
  - `waitlist.readiness.ts` / `.repository.ts` / `worker-readiness.ts` / `worker-bootstrap.ts`
  - `waitlist.webhook.routes/service/repository.ts`
  - `waitlist.confirmation-email` support/maintenance/schema-readiness/pricing/time/types files
- **43 waitlist test files** including `tests/waitlist.direct-email.test.ts`, registration, admin HTTP, readiness, worker reliability, retry, security, normalization, rollout/integration tests, and helper repositories.
- **6 waitlist/campaign-related migration files** present:
  - `20261216120000_add_waitlist_launch_2027`
  - `20261216130000_add_waitlist_confirmation_provider_message_id`
  - `20261216140000_add_waitlist_confirmation_claim_token`
  - `20261216150000_add_launch_campaign_content`
  - `20261225190000_phase19kc_confirmation_worker_activation_safety`
  - `20261228120000_phase20b_automatic_rollout_and_canonical_email`
- Supporting files present: `src/core/middleware/waitlist-rate-limits.ts`, `src/infrastructure/email/templates/waitlist-confirmation-email.ts`, `waitlist-campaign-email.ts`, `scripts/preview-waitlist-confirmation-email.ts`, `src/app.ts` waitlist route mounting, `src/server.ts` direct/campaign lifecycle wiring, `src/config/env.ts` direct/rate-limit/launch config, `.github/workflows/ci.yml`, and API contracts/Swagger.

Verified Phase 23C–23E signatures in main worktree:

- Direct outcome type `ACCEPTED | FAILED | RECONCILIATION_REQUIRED`
- `WaitlistDirectConfirmationEmailDelivery` class and direct claim method
- `sendWaitlistConfirmationEmail` call after persistence
- `ALREADY_REGISTERED` / duplicate path
- Direct test file present with 17+ test cases

### Other candidate worktrees

Both `backend-waitlist-integration-2027` and `backend-waitlist-launch-2027` have only **28 waitlist modules** and **25 waitlist tests**; each is missing these 8 modules present in main worktree:

- `waitlist.confirmation-email.failures.ts`
- `waitlist.confirmation-email.policy.ts`
- `waitlist.direct-email.service.ts`
- `waitlist.maintenance-scope.ts`
- `waitlist.schema-readiness.ts`
- `waitlist.webhook.repository.ts`
- `waitlist.webhook.routes.ts`
- `waitlist.webhook.service.ts`

They also miss 18 test files relative to main worktree (including `waitlist.direct-email.test.ts`, `waitlist.phase20b.*`, `waitlist.phase21g.*`, `waitlist.webhook.security.test.ts`, `waitlist.activation-safety.policy.test.ts`, etc.) and lack latest migrations:

- `backend-waitlist-integration-2027`: missing `20261225190000_phase19kc_confirmation_worker_activation_safety` and `20261228120000_phase20b_automatic_rollout_and_canonical_email` (35 vs 37).
- `backend-waitlist-launch-2027`: missing those plus 5 earlier migrations (30 vs 37).

**Conclusion:** only `/home/codedrill/dutt/backend` contains the complete validated Phase 23C–23E waitlist implementation. Candidate branch names do not identify the source; all branch refs are still at `fbc5ffd`.

---

## 7. Migration integrity comparison

### Main worktree / HEAD / index / local DB

| Scope                                           |            Migration SQL count | Key observation                                                                                                                     |
| ----------------------------------------------- | -----------------------------: | ----------------------------------------------------------------------------------------------------------------------------------- |
| `HEAD` (`git ls-tree HEAD prisma/migrations`)   |                         **26** | Missing 11 migrations present in main worktree, including all 6 waitlist/confirmation/campaign/rollout migrations after `20261215`. |
| Git index (`git ls-files prisma/migrations`)    |                         **22** | Missing 15 worktree migrations; has 2 staged additions (`20261114120000...`, `20261121120000...`) and 6 staged deletions.           |
| Main worktree `/home/codedrill/dutt/backend`    |                         **37** | Complete ordered set; all 6 waitlist-related migrations present.                                                                    |
| Local DB `_prisma_migrations` (read-only query) | **37 applied / 0 rolled back** | Local DB schema matches main worktree migration count; 73 public tables.                                                            |
| `backend-waitlist-integration-2027` worktree    |                         **35** | Missing 2 latest migrations (`20261225190000...`, `20261228120000...`).                                                             |
| `backend-waitlist-launch-2027` worktree         |                         **30** | Missing 7 migrations relative to main worktree (see Section 6/8).                                                                   |

Exact main-worktree migrations missing from `HEAD` (11):

1. `20261114120000_provider_api_audit_observability`
2. `20261114140000_provider_api_call_webhook_ingress`
3. `20261115140000_orchestration_controlled_first_live_marker`
4. `20261121120000_operator_finance_test_flags`
5. `20261122120000_provider_cost_absorption`
6. `20261216120000_add_waitlist_launch_2027`
7. `20261216130000_add_waitlist_confirmation_provider_message_id`
8. `20261216140000_add_waitlist_confirmation_claim_token`
9. `20261216150000_add_launch_campaign_content`
10. `20261225190000_phase19kc_confirmation_worker_activation_safety`
11. `20261228120000_phase20b_automatic_rollout_and_canonical_email`

Exact main-worktree migrations missing from current index (15):

- `20261114140000_provider_api_call_webhook_ingress`
- `20261115140000_orchestration_controlled_first_live_marker`
- `20261122120000_provider_cost_absorption`
- `20261123120000_refund_reconciliation_audit` (staged D)
- `20261124120000_refresh_token_rotation` (staged D)
- `20261125120000_operational_polling_claim` (staged D)
- `20261126120000_refund_reconciliation_scheduler` (staged D)
- `20261127120000_cancellation_active_unique` (staged D)
- `20261215120000_refresh_session_coordination` (staged D)
- `20261216120000_add_waitlist_launch_2027`
- `20261216130000_add_waitlist_confirmation_provider_message_id`
- `20261216140000_add_waitlist_confirmation_claim_token`
- `20261216150000_add_launch_campaign_content`
- `20261225190000_phase19kc_confirmation_worker_activation_safety`
- `20261228120000_phase20b_automatic_rollout_and_canonical_email`

### Migration risks / requirements

- Do **not** modify migration SQL; use the exact main-worktree 37 migrations byte-for-byte in the release commit.
- Production/local DB migration preflight risks from Phase 22B4 remain:
  - `20261216150000_add_launch_campaign_content/migration.sql` adds `NOT NULL` `body`/`subject`; safe only after checking/backfilling any existing `LaunchCampaign` rows.
  - `20261228120000_phase20b_automatic_rollout_and_canonical_email/migration.sql` aborts if duplicate/canonical-email rows exist; local DB is clean but production data preflight is separate owner-authorized work.
- Local DB is already applied to 37/37; no migration execution is authorized or needed in this phase.

---

## 8. CI workflow assessment

### Backend workflow (`.github/workflows/ci.yml`)

- File exists in main worktree but is **untracked** (`?? .github/workflows/ci.yml`); `HEAD` and index have zero workflow files.
- Current triggers:
  - `on.push.branches: [integration]`
  - `on.pull_request.branches: [integration]`
  - Current candidate/release branches (`workspace-waitlist-integration-2027`, `waitlist-integration-2027`, `waitlist-launch-2027`) are not triggered; no `workflow_dispatch`.
- Current job:
  - Checks out Backend; checks out Admin repository `duut04-cmyk/duut-admin-panel` at **`ref: control-panel`** (older Admin branch without waitlist source) and does not check out Customer Platform.
  - Runs `npm ci`, typecheck, ESLint, Prisma validate, test suite, build.
  - Backend tests directly import `../../admin-panel/src/*` and cross-app `tests/waitlist.cross-application-policy-consistency.test.ts` references `../../admin-panel/...` and `../../customer-platform/`; CI topology must provide compatible pinned sibling Admin/Customer checkouts or a documented contract job, not `control-panel`.
- Backend workflow does not include migration inventory/checksum gate, disposable PostgreSQL integration gate, audit policy gate, or worker/email safety checks (Phase 22B4 P1-09).

### Customer/Admin workflows

- Customer main `waitlist-integration-2027` has staged deletion + untracked replacement for `.github/workflows/ci.yml`; triggers currently `[redesign, waitlist-launch-2027]`, excluding active `waitlist-integration-2027`.
- Admin main `waitlist-integration-2027` has staged deletion + untracked replacement for `.github/workflows/ci.yml`; triggers `[control-panel, waitlist-launch-2027]`, excluding active `waitlist-integration-2027`.
- Cross-repo release CI must pin compatible Backend/Customer/Admin commits; current backend workflow's Admin `control-panel` ref and omitted Customer checkout are release blockers.

**Conclusion:** CI workflow is not release-ready; correction requires owner-approved workflow edits and commit in a later implementation phase (not Phase 23F1).

---

## 9. Recommended authoritative branch

**Authoritative source:** the uncommitted worktree at `/home/codedrill/dutt/backend`, currently attached to **`workspace-waitlist-integration-2027`**.

Reasons:

- Only this worktree contains the complete direct Resend service, 36 waitlist modules, 43 waitlist tests, all 37 migrations, updated Admin/Customer contracts/support files, and the validated Phase 23C–23E behavior.
- Both `waitlist-integration-2027` and `waitlist-launch-2027` worktrees are at the same commit `fbc5ffd` but are incomplete/divergent older copies (28 modules, 25 tests, missing direct service/latest migrations).
- Candidate branch refs are all still `fbc5ffd`; the authoritative source is currently the **worktree contents**, not any committed branch SHA. It must be converted into an owner-approved clean commit before it is a release source.

Do not switch to or copy from the other candidate worktrees; do not discard their work.

---

## 10. Recommended release branch

**Recommended clean release branch:** create a new branch **`release/waitlist-2027`** pointing at the owner-approved clean release commit produced from the authoritative main worktree (using temporary-index commit construction, Section 11). This avoids modifying/overwriting either stale candidate worktree or its branch while creating an immutable reviewable branch/SHA.

- If owner policy requires using one of the existing candidate names, use **`workspace-waitlist-integration-2027`** as the release integration branch after the clean commit is verified (its worktree already holds the validated source), and do **not** use `waitlist-integration-2027` or `waitlist-launch-2027` as release refs until their stale worktrees are separately archived/retired by owner approval.
- Do not push any branch in Phase 23F1; release branch creation/commit/push requires a separate owner-approved implementation phase.
- Required release commits (minimum):
  1. **Release source commit** from reviewed main-worktree allowlist, including all waitlist source/tests/support files and all 37 migration SQL files unchanged (byte-verified against worktree); exclude `.env`, secrets, and unreviewed local artifacts/reports unless owner explicitly allowlists them.
  2. **CI workflow correction commit** on the release branch: fix triggers (`release/waitlist-2027`/canonical branch + `workflow_dispatch`), pin compatible Customer/Admin checkout SHAs for sibling tests, and add owner-approved CI/security/migration gates.
  3. Optional separate immutable **migration manifest verify commit** if owner wants migration files reviewed independently; never edit migration SQL.
- Before production/live release: separate owner-approved migration preflight/backup/PITR plan for #35/#37, security exception decisions, and production config/DNS/Resend verification.

---

## 11. Exact safe next-step commands

> **DO NOT RUN THESE COMMANDS IN PHASE 23F1.** They are for a separately owner-approved implementation phase (e.g., Phase 23F2/23F3). They intentionally avoid `git reset --hard`, `git clean`, `git checkout -f`, destructive restore, branch switching, merges, and index overwrite in the active worktree. All commands are from `/home/codedrill/dutt/backend` unless noted. Replace placeholders only after owner review.

### A. Private backup before any staging/commit (no source modification)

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
# Private worktree archive; deliberately excludes secrets and heavy dependencies.
tar --exclude='./.git' --exclude='./node_modules' --exclude='./.env' \
  --exclude='./.env.local' --exclude='./.env.production' \
  -czf "$BACKUP_DIR/worktree-excluding-secrets.tar.gz" .
```

### B. Construct clean release commit without touching active worktree/index

Create a reviewed allowlist file outside the repo (one path per line) containing the owner-approved release paths. At minimum verify it includes all waitlist source/tests/support files, all 37 `prisma/migrations/*/migration.sql`, `prisma/schema.prisma`, `.env.example`, package/lock files, updated `src/server.ts`, `src/app.ts`, `src/config/env.ts`, `src/routes/index.ts`, and reviewed supporting files; **never include `.env` or local report artifacts unless explicitly approved**. Do not infer allowlist from all 395 dirty paths blindly.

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
if GIT_INDEX_FILE="$IDX" git ls-files --error-unmatch .env >/dev/null 2>&1; then
  echo "REFUSING: .env staged"; exit 1
fi
GIT_INDEX_FILE="$IDX" git diff --cached --check
# Expected counts for the authoritative main tree:
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'prisma/migrations/*/migration.sql' | wc -l)" -eq 37
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'src/modules/waitlist/*' | wc -l)" -eq 36
test "$(GIT_INDEX_FILE="$IDX" git ls-files 'tests/*waitlist*' | wc -l)" -eq 43
# Verify every staged migration blob equals the current worktree file byte-for-byte.
for f in prisma/migrations/*/migration.sql; do
  staged="$(GIT_INDEX_FILE="$IDX" git rev-parse ":$f")"
  worktree="$(git hash-object "$f")"
  [ "$staged" = "$worktree" ] || { echo "MIGRATION MISMATCH: $f"; exit 1; }
done
TREE="$(GIT_INDEX_FILE="$IDX" git write-tree)"
COMMIT="$(git commit-tree "$TREE" -p fbc5ffdfe1333b224ea74d873c51f19f971fe9cf -m 'release: recover complete waitlist backend source and migration manifest')"
echo "candidate_tree=$TREE candidate_commit=$COMMIT"
git show --stat --oneline "$COMMIT"
git diff --name-status HEAD "$COMMIT" | sed -n '1,160p'
```

Review `candidate_commit`/diff before creating any branch ref. This leaves the active worktree, current index, `HEAD`, and all existing branches/worktrees untouched.

### C. Create clean release branch only after owner approves candidate commit

```bash
set -euo pipefail
cd /home/codedrill/dutt/backend
# Use the exact COMMIT printed/reviewed from Step B; substitute it explicitly.
COMMIT=<reviewed-candidate-commit-sha>
if git show-ref --verify --quiet refs/heads/release/waitlist-2027; then
  echo "REFUSING: branch release/waitlist-2027 already exists"; exit 1
fi
git update-ref refs/heads/release/waitlist-2027 "$COMMIT" \
  0000000000000000000000000000000000000000
git show --no-patch --format='%H %s' refs/heads/release/waitlist-2027
# Verify active worktree/index untouched:
git status --short --untracked-files=all | sha256sum
```

### D. CI correction plan (owner-approved later phase)

In a separate authorized edit phase, update and review `.github/workflows/ci.yml`, then stage only that corrected workflow onto a new branch/commit (using the same temporary-index method):

- Add canonical release branch trigger (`release/waitlist-2027` or owner-chosen branch) + `workflow_dispatch`; do not rely on `[integration]` only.
- Check out pinned compatible Admin and Customer release SHAs into sibling `admin-panel` and `customer-platform` directories; replace Admin `ref: control-panel`.
- Include typecheck, lint, Prisma validation, tests, build, and owner-approved migration/security/audit gates. Do not change package versions or workflows in Phase 23F1.
- Do not push until owner approves branch creation, CI edits, secrets policy, and remote publication.

**No command above was executed during Phase 23F1.**

---

## 12. Outstanding blockers

1. **P0 — No committed waitlist release SHA exists:** all candidate branches point `fbc5ffd`; complete implementation is worktree-only/untracked. Owner approval required for clean allowlist, temporary-index commit creation, and branch ref.
2. **P0 — Stale staged index:** 18 staged deletions are identical to HEAD and exist in worktree; current index also has stale staged modifications/additions and cannot be committed. Preserve/backup before any approved clean staging; do not use destructive restore/reset/clean.
3. **P0 — Migration manifest split:** worktree 37, HEAD26, index22, integration worktree35, launch worktree30; release commit must stage all 37 worktree migrations unchanged. Local DB is 37/37 applied; production preflight for migration #35/#37 remains separate.
4. **P0 — CI workflow not release-usable:** Backend workflow is untracked, triggers only `integration`, checks out Admin `control-panel`, omits Customer; Customer/Admin workflow triggers exclude active branch names and replacements are not in indexed release state. Separate owner-approved CI edit/commit required.
5. **P1 — Cross-repository dependency alignment:** Backend release commit must be paired with matching Customer main worktree (`waitlist-integration-2027` @ `96b3d96`) and Admin main worktree (`waitlist-integration-2027` @ `e99fe3e`) release commits; their launch worktrees are older/incomplete. CI must provision pinned sibling checkouts.
6. **P1 — Release source allowlist decision:** main worktree includes unrelated Shiprocket/provider/finance/auth/uncommitted files/reports/docs in addition to waitlist; owner must approve exact release file allowlist and exclude `.env`, local reports/artifacts, and any secrets.
7. **P1 — Phase 23E findings unrelated to Git recovery remain open:** Customer stale `WaitlistNextSteps` copy, `127.0.0.1` hydration issue, stuck `SENDING` recovery gap, timeout alignment, delivery observability/webhook, direct-delivery kill switch, Redis distributed rate limits, production DNS/domain/backup preflight, and prior security exception decisions. Git recovery alone does not make the release production-ready.
8. **P1 — Remote publication/owner approval:** no remote waitlist branch exists; `origin` push requires explicit owner approval and credentials/branch policy. Do not push in Phase 23F1.

**Final verdict:** **AUTHORITATIVE RELEASE SOURCE IDENTIFIED — OWNER APPROVAL REQUIRED**
