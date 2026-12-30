# Phase 28D — Hook-Safe Commit Authorization and Remediation Assessment Report

**Phase:** Phase 28D — Controlled Git Integrity Assessment (No Commit Creation)  
**Execution date/time (UTC):** 2026-12-30 08:37 UTC baseline/revalidation window  
**Final verdict:** **ASSESSMENT COMPLETE — SAFE REMEDIATION PATH IDENTIFIED — OWNER APPROVAL REQUIRED**

## A. Executive Summary

- **Phase:** Phase 28D — Hook-Safe Commit Authorization and Remediation Assessment.
- **Final verdict:** **ASSESSMENT COMPLETE — SAFE REMEDIATION PATH IDENTIFIED — OWNER APPROVAL REQUIRED**.
- **Repositories inspected:** 3 (`backend`, `customer-platform`, `admin-panel`).
- **Approved commit groups:** 9; **approved files:** 443; all 9 groups/443 paths match Phase 28B and all 443 file/blob integrity checks pass (0 mismatches).
- **Identified hook blockers:** 1 systemic pre-commit/lint-staged mutation blocker affecting all 9 commits (active in all 3 repositories), with **106 approved files** proven unformatted and subject to automatic rewrite: the previously reported **78 Backend B1 files** plus **28 additional approved files discovered by this full scan** (17 Backend B2 docs, 1 Customer C2 doc, 10 Admin A1 provider-cost source files). All 106 currently match their Phase 28B verified blobs; automatic formatting would change those blobs and invalidate the existing approval for those contents.
- **Identified identity blockers:** 1 Backend author/committer identity blocker (Backend local/global `user.name`/`user.email` unset; one-shot environment-scoped identity mechanism verified read-only). Customer/Admin local identity exists but Admin local config differs from recent Admin commit history; owner must confirm exact approved identities.
- **No commits, pushes, tags, config changes, staging/unstaging, file edits, formatting writes, lint fixes, hook bypasses, or lint-staged execution occurred.** Only read-only inspection and in-memory Prettier output comparison were performed; this report is the only new repository file (untracked, outside the nine approved commit groups).
- **Recommendation:** **Option C — perform formatting remediation in a separately authorized phase, update temp-index blobs/manifests, repeat full candidate regression verification, renew owner approval, then resume the nine-commit procedure**. Owner may additionally authorize validation-only hooks (Option B) to remove lint-staged mutation/stash risk; Options A/B/D alone do not cleanly satisfy all constraints.

## B. Phase 28C Blocker Review

|   # | Phase 28C blocker                                                  | Current status in Phase 28D                                               | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --: | ------------------------------------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Active Husky pre-commit hooks                                      | **CONFIRMED — ACTIVE**                                                    | All repos have local `core.hooksPath=.husky/_`; `HUSKY` env unset; `~/.huskyrc` and `~/.config/husky/init.sh` absent. `.husky/_/pre-commit` shim resolves to tracked `.husky/pre-commit`; all three exist and are executable.                                                                                                                                                                                                    |
|   2 | `lint-staged` automatic formatting commands                        | **CONFIRMED — MUTATING**                                                  | `.husky/pre-commit` runs `npx lint-staged`; Backend config runs `eslint --fix` + `prettier --write` for JS/TS and `prettier --write` for JSON/MD; Customer/Admin run `eslint --fix` + `prettier --write` for JS/TS and `prettier --write` for JSON/CSS/MD. lint-staged README/source confirms default backup stash via `git stash push --keep-index` and revert on failure; mutates worktree/staged content and Git stash state. |
|   3 | Backend Prettier failures across 78 approved files                 | **CONFIRMED + EXPANDED TO 106 APPROVED FILES**                            | Phase 28C 78 Backend B1 files confirmed; full approved-set scan found 17 additional Backend B2 docs + 1 Customer C2 doc + 10 Admin A1 files = 106 unformatted approved files, all matched by lint-staged globs. Every failing file would be changed by Prettier; all 106 have Phase28B blob match currently.                                                                                                                     |
|   4 | Potential modification of approved contents during hook execution  | **CONFIRMED RISK**                                                        | All 106 unformatted files would be rewritten by `prettier --write` inside pre-commit; additionally `eslint --fix` capability is mutating even where no lint errors are currently known; hook also runs builds/typecheck writing ignored artifacts and lint-staged can create/restore Git stash entries. Running hooks would change approved blobs and/or repository state; skipping hooks is prohibited.                         |
|   5 | Missing Backend author/committer identity                          | **CONFIRMED; SAFE ENV MECHANISM IDENTIFIED; OWNER CONFIRMATION REQUIRED** | Backend local/global `user.name`/`user.email` unset; `git var GIT_AUTHOR_IDENT` fails rc=128 without env. Existing Backend last 5 commits consistently use `neetincodedrill <neetinnegi.codedrill@gmail.com>` for author and committer. One-shot `GIT_AUTHOR_NAME/EMAIL` + `GIT_COMMITTER_NAME/EMAIL` env test read-only returned rc=0 and left config unset.                                                                    |
|   6 | Prohibition on skipping hooks / changing config / modifying source | **UNCHANGED — HARD CONSTRAINTS**                                          | No `--no-verify`, `HUSKY=0`, config edits, hook edits, staging or source modifications were used; Phase 28D is assessment-only.                                                                                                                                                                                                                                                                                                  |

## C. Repository Baseline

Phase 28C baseline revalidated read-only. All roots, branches, HEADs, remotes, tags, hook paths and active index SHA-256 values match Phase 28B/28C baselines. The only baseline delta from Phase 28C before this report is the expected untracked Phase 28C report created by Phase 28C in Backend. This Phase 28D report is created after baseline capture and is likewise untracked/outside approved scope.

### C.1 `backend`

- Git root: `/home/codedrill/dutt/backend`; branch: `release/phase28-doot-candidate`; HEAD: `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` (matches expected Phase 28B/28C starting SHA).
- Working-tree status: raw rows `395`, unique paths `378`, staged `68`, unstaged `111`, untracked (excl. ignored) `249`.
- Staged diff stat tail: ` 68 files changed, 1213 insertions(+), 4685 deletions(-)`; unstaged diff stat tail: ` 111 files changed, 7240 insertions(+), 2189 deletions(-)`.
- Upstream: none configured (`fatal: no upstream configured for branch 'release/phase28-doot-candidate'`). Merge/rebase state: none (`empty`). Tags: none. Remotes unchanged: `origin	git@github.com:duut04-cmyk/doot-backend.git (fetch); origin	git@github.com:duut04-cmyk/doot-backend.git (push)`.
- Hook path: `core.hooksPath=.husky/_` from `file:.git/config	.husky/_`. Active `.git/index` SHA-256: `4f778b557049b50fd8f80fd182e28ffb6c46aaa6f8c546ea1456fa2546291947` — unchanged from Phase 28C.
- Recent commits (log -5): `fbc5ffd fix(backend): harden API validation, rate limiting, and operational polling`; `035777f fix(backend): harden authentication and coordinate session refresh`; `eff7f75 fix(backend): handle booking and payment idempotency conflicts`; `637b979 feat(backend): add P0-P2 coordination schemas and configuration`; `5864426 resolve the authentication issue`
- Preserved unrelated changes: existing staged stale-index state and worktree changes remain exactly as before; Phase 28C report status in Backend: `?? docs/phase28c-controlled-local-commit-creation-report.md`. No staged/unstaged changes introduced by Phase 28D; this report is the only new untracked file after baseline.

### C.2 `customer-platform`

- Git root: `/home/codedrill/dutt/customer-platform`; branch: `release/phase28-doot-candidate`; HEAD: `96b3d962dabc48a4e4a77fef03aa14ffd439930b` (matches expected Phase 28B/28C starting SHA).
- Working-tree status: raw rows `146`, unique paths `130`, staged `51`, unstaged `63`, untracked (excl. ignored) `67`.
- Staged diff stat tail: ` 51 files changed, 296 insertions(+), 2052 deletions(-)`; unstaged diff stat tail: ` 63 files changed, 3327 insertions(+), 1785 deletions(-)`.
- Upstream: none configured (`fatal: no upstream configured for branch 'release/phase28-doot-candidate'`). Merge/rebase state: none (`empty`). Tags: none. Remotes unchanged: `origin	git@github-dutt:duut04-cmyk/customer-platform.git (fetch); origin	git@github-dutt:duut04-cmyk/customer-platform.git (push)`.
- Hook path: `core.hooksPath=.husky/_` from `file:.git/config	.husky/_`. Active `.git/index` SHA-256: `7a046b690aa81f59ed9a604f82dddabc36b84f29212504c32cad532d5044269e` — unchanged from Phase 28C.
- Recent commits (log -5): `96b3d96 ci(customer): add customer-platform CI workflow`; `cba8f57 fix(customer): stabilize booking retries, polling lifecycle, and session refresh`; `4a8af0f fix(customer): harden redirects, uploads, and identity validation`; `7e66e69 working on it`; `16ad42b redesign completed`
- Preserved unrelated changes: existing staged stale-index state and worktree changes remain exactly as before; Phase 28C report status in Backend: `not present in this repo`. No staged/unstaged changes introduced by Phase 28D; this report is the only new untracked file after baseline.

### C.3 `admin-panel`

- Git root: `/home/codedrill/dutt/admin-panel`; branch: `release/phase28-doot-candidate`; HEAD: `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` (matches expected Phase 28B/28C starting SHA).
- Working-tree status: raw rows `217`, unique paths `207`, staged `49`, unstaged `57`, untracked (excl. ignored) `150`.
- Staged diff stat tail: ` 49 files changed, 415 insertions(+), 1525 deletions(-)`; unstaged diff stat tail: ` 57 files changed, 3954 insertions(+), 1492 deletions(-)`.
- Upstream: none configured (`fatal: no upstream configured for branch 'release/phase28-doot-candidate'`). Merge/rebase state: none (`empty`). Tags: none. Remotes unchanged: `origin	git@github.com:duut04-cmyk/duut-admin-panel.git (fetch); origin	git@github.com:duut04-cmyk/duut-admin-panel.git (push)`.
- Hook path: `core.hooksPath=.husky/_` from `file:.git/config	.husky/_`. Active `.git/index` SHA-256: `a9e84c00c376953e845e644259bdc7d8adbb4b38b4f55184b2d7c5f569b363bf` — unchanged from Phase 28C.
- Recent commits (log -5): `e99fe3e ci(admin): add admin-panel CI workflow and documentation`; `87dc374 fix(admin): align reporting windows and chart dates to IST boundaries`; `1409ec7 fix(admin): coordinate admin sessions and harden BFF routes`; `834b157 admin-panel redesign completed`; `47626df payment page updated for skelton as well as payment list`
- Preserved unrelated changes: existing staged stale-index state and worktree changes remain exactly as before; Phase 28C report status in Backend: `not present in this repo`. No staged/unstaged changes introduced by Phase 28D; this report is the only new untracked file after baseline.

## D. Hook Architecture

**Common chain (all three repositories, verified from actual files):**

1. Git reads local repo config `core.hooksPath=.husky/_` (`file:.git/config`). It invokes `.husky/_/pre-commit`.
2. `.husky/_/pre-commit` is `#!/usr/bin/env sh` followed by `. "$(dirname "$0")/h"`.
3. `.husky/_/h`: optional debug if `HUSKY=2`; sets `n=$(basename "$0")`, `s=$(dirname "$(dirname "$0")")/$n` (resolves `.husky/pre-commit`); exits 0 if `$s` absent; sources `~/.huskyrc`/`~/.config/husky/init.sh` only if present (both absent here); **exits 0 if `HUSKY=0`** (env `HUSKY` is unset, and setting HUSKY=0 is prohibited); prepends `node_modules/.bin` to PATH; runs `sh -e "$s" "$@"`; emits failure message and propagates exit code.
4. `.husky/pre-commit` is tracked in each repo and is the only active `.husky/<hook>` file. `.husky/prepare-commit-msg`, `.husky/commit-msg`, `.husky/post-commit` and `.husky/pre-push` are absent, so `.husky/_/h` exits 0 for those shims (no custom logic). `.husky/_/husky.sh` is legacy/deprecated message only, not invoked by this chain.
5. No custom hook scripts/dependencies beyond the commands listed below exist; `lint-staged` configuration lives in each `package.json` (`lint-staged` key), and commands invoke repo `node_modules/.bin` via PATH. No Husky init script exists.

**Installed tool versions:** Backend `lint-staged 17.5.1`, `prettier 3.9.8`, `eslint 10.17.0`, `prisma 6.19.3`, `vitest 4.1.12`; Customer `lint-staged 17.5.0`, `prettier 3.9.6`, `eslint 9.39.5`, `vitest 4.1.12`, `next 16.5.3`; Admin `lint-staged 17.5.1`, `prettier 3.9.6`, `eslint 9.39.5`, `vitest 4.1.12`, `next 16.5.3`.

| Repo | Exact pre-commit command sequence | Classification / effect |
| ---- | --------------------------------- | ----------------------- |

### `backend`

- `npx lint-staged` — **DEFINITELY MUTATING**: package lint-staged glob `*.{js,jsx,ts,tsx,mjs,cjs}` runs `eslint --fix` then `prettier --write`; glob `*.{json,md}` runs `prettier --write`. Operates on staged files (respects `GIT_INDEX_FILE` if set) and can modify worktree + restart staged index. Default `stash: true` creates backup Git stash via `git stash push --keep-index` and can revert/reset on failure (verified installed lint-staged README/source).
- `npm run prisma:validate` -> `prisma validate` — **READ-ONLY validation** of `prisma/schema.prisma` + env var loading (no DB mutation; no source writes). Depends on local `.env`/env availability; no network required.
- `npm run typecheck` -> `tsc -p tsconfig.json --noEmit` — **READ-ONLY** TypeScript check (Backend tsconfig has no incremental setting; no emit). Reads tsconfig/src; no source writes.
- `npm run test` -> `vitest run` — **TEST EXECUTION / NON-MUTATING TO APPROVED FILES** (runs all tests; may use temp dirs; Phase 28B full candidate suite passed; no `--fix`/write behavior). Depends on env/mocks; tests skip DB-gated files without disposable DB env.
- `npm run build` -> `prisma generate && tsc -p tsconfig.json` — **DEFINITELY MUTATING IGNORED ARTIFACTS**: writes `node_modules/@prisma/client` generated client and `dist/` JS/declarations/maps (all ignored). Does not modify approved source, but changes filesystem and takes build time.

### `customer-platform`

- `npx lint-staged` — **DEFINITELY MUTATING**: glob `*.{js,jsx,ts,tsx,mjs}` runs `eslint --fix` + `prettier --write`; glob `*.{json,css,md}` runs `prettier --write`; default backup stash/Git state operations as above.
- `npm run typecheck` -> `tsc --noEmit` — **READ-ONLY TO SOURCE / MUTATES IGNORED ARTIFACT**: tsconfig has `incremental: true`; may write `tsconfig.tsbuildinfo` (ignored).
- `npm run test` -> `vitest run` — **TEST EXECUTION** with repo vitest config; no source write; Phase 28B full candidate tests passed.
- `npm run build` -> `NODE_ENV=production next build` — **DEFINITELY MUTATING IGNORED ARTIFACTS**: writes `.next/`, ignored `next-env.d.ts` and build outputs; may read `.env.local` local env (non-production placeholder/public values); no approved source change expected.

### `admin-panel`

- `npx lint-staged` — **DEFINITELY MUTATING**: glob `*.{js,jsx,ts,tsx,mjs}` runs `eslint --fix` + `prettier --write`; glob `*.{json,css,md}` runs `prettier --write`; default stash/Git state operations as above.
- `npm run typecheck` -> `tsc --noEmit` — **READ-ONLY TO SOURCE / MUTATES IGNORED ARTIFACT**: tsconfig has `incremental: true`; may write `tsconfig.tsbuildinfo` (ignored).
- `npm run test` -> `vitest run` — **TEST EXECUTION** with repo vitest config; no source write; Phase 28B full candidate tests passed.
- `npm run build` -> `next build` — **DEFINITELY MUTATING IGNORED ARTIFACTS**: writes `.next/`, ignored `next-env.d.ts`/build outputs; reads local `.env.local` at build/runtime; no approved source changes expected.

## E. Prettier Failure Analysis

### E.1 Applicable configuration and cause determination

- **Configuration:** all three repos have identical `.prettierrc`: `{ "semi": true, "singleQuote": false, "tabWidth": 2, "trailingComma": "all", "printWidth": 88 }`. `.prettierignore`: Backend excludes `dist`, `node_modules`, `coverage`, `package-lock.json`, `prisma/migrations`; Customer/Admin exclude `.next`, `out`, `build`, `node_modules`, `package-lock.json`. None of the failing approved files is ignored.
- **Version/parser:** Backend uses Prettier `3.9.8` for its 78 B1 failures (and 17 B2 docs); Customer/Admin use `3.9.6` for their 1/10 failures. All 78 B1 failures parse via inferred parser `typescript` (77 `.ts`) or `json` (1 `.json`). No Prettier plugins configured; no CRLF line endings in any failing file; all failing files use one identical config per repo.
- **Cause:** formatting failures are **content-formatting drift in worktree/approved files**, not version/config/plugin/line-ending mismatch: 48 of the 78 are new untracked files never formatted; 24 are tracked files whose HEAD version was Prettier-formatted but whose worktree edit left them unformatted (worktree regression); 6 are tracked files with pre-existing unformatted style in HEAD that were also modified unformatted in worktree. No tracked-but-unchanged unformatted file occurs in B1. **All 78 worktree blobs match Phase 28B temp-index blobs (78/78 MATCH)**, so current approved content is intact; every Prettier-formatted output differs from those blobs (would change SHA-256), making automatic formatting an approved-content change. Aggregate in-memory formatting diff across the 78 files: 443 added lines, 517 removed lines; every file formatting-only per Prettier formatter output (no files were rewritten).
- **Additional discovery beyond Phase 28C:** full scan of all 443 approved paths using each repo installed Prettier/config found **28 more approved files failing Prettier**: 17 Backend B2 Markdown docs, 1 Customer C2 Markdown doc, 10 Admin A1 `.ts`/`.tsx` provider-cost files. Total **106 approved files across B1/B2/C2/A1**; all 106 match Phase28B temp-index blobs and all 106 match lint-staged glob patterns (would be rewritten by hooks). Detailed 78-row required analysis is below; additional 28 are listed separately.

### E.2 All 78 Backend B1 failing files (required analysis)

|   # | Path                                                                                         | Repo/Group       | Type / Tracked            | Applicable Prettier config / version                                                       | HEAD formatted? / Worktree modified? / Pre-existing? / Formatting-only? / Phase28B approved?                                                      | Failure classification                                   | Formatting diff (+/- lines, hunks) | Expected modification risk                                                              | Phase 28B blob integrity                                                          |
| --: | -------------------------------------------------------------------------------------------- | ---------------- | ------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
|   1 | `src/config/logger.ts`                                                                       | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-3 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   2 | `src/infrastructure/email/email.service.ts`                                                  | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +1/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   3 | `src/infrastructure/email/templates/waitlist-campaign-email.ts`                              | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-6 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   4 | `src/modules/admin-finance/admin-finance.operator-test-scope.ts`                             | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   5 | `src/modules/admin-finance/admin-finance.repository.ts`                                      | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +24/-24 (3 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   6 | `src/modules/admin-finance/admin-finance.service.ts`                                         | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +4/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   7 | `src/modules/booking/booking-provider-cost-admin.refund.ts`                                  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-9 (4 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   8 | `src/modules/booking/booking-provider-cost-admin.review.ts`                                  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +38/-22 (7 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   9 | `src/modules/booking/booking-provider-cost-admin.service.ts`                                 | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +11/-13 (4 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  10 | `src/modules/booking/booking-provider-cost-admin.types.ts`                                   | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  11 | `src/modules/booking/booking.provider-cost.ts`                                               | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-2 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  12 | `src/modules/booking/booking.repository.ts`                                                  | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +3/-2 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  13 | `src/modules/booking/booking.service.ts`                                                     | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +6/-10 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  14 | `src/modules/cancellation/cancellation.eligibility.ts`                                       | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +3/-11 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  15 | `src/modules/cancellation/cancellation.service.ts`                                           | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +8/-4 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  16 | `src/modules/delivery/delivery.transitions.ts`                                               | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +1/-5 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  17 | `src/modules/operations/operational-context.ts`                                              | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +2/-4 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  18 | `src/modules/operations/scheduled-job.lock.ts`                                               | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-15 (4 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  19 | `src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts`               | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-4 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  20 | `src/modules/orchestration/orchestration.constants.ts`                                       | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +2/-9 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  21 | `src/modules/orchestration/orchestration.service.ts`                                         | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +3/-2 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  22 | `src/modules/payment/gateways/refund-gateway-outcome.ts`                                     | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-2 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  23 | `src/modules/payment/payment.repository.ts`                                                  | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  24 | `src/modules/payment/payment.service.ts`                                                     | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +22/-24 (9 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  25 | `src/modules/provider/adapters/provider-api-extract-ids.ts`                                  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  26 | `src/modules/provider/adapters/provider-api-redaction.ts`                                    | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  27 | `src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts`                     | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  28 | `src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts`                  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  29 | `src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts`                     | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +2/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  30 | `src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts`                     | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +2/-2 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  31 | `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts` | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +14/-11 (5 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  32 | `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts`     | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  33 | `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts` | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-2 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  34 | `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts`     | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  35 | `src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts`                  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  36 | `src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts`      | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +5/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  37 | `src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts`          | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +12/-13 (1 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  38 | `src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts`               | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-2 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  39 | `src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts`               | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-5 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  40 | `src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts`                     | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  41 | `src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts`  | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  42 | `src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts`                | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  43 | `src/modules/provider/adapters/shiprocket/shiprocket.constants.ts`                           | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  44 | `src/modules/provider/adapters/shiprocket/shiprocket.types.ts`                               | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +3/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  45 | `src/modules/provider/provider-api-call.repository.ts`                                       | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  46 | `src/modules/provider/provider-api-call.service.ts`                                          | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +9/-7 (5 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  47 | `src/modules/provider/provider-http-audit-context.ts`                                        | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  48 | `src/modules/provider/provider.delivery-link.prisma.ts`                                      | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-5 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  49 | `src/modules/provider/provider.webhook.repository.ts`                                        | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-2 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  50 | `src/modules/provider/webhook/shiprocket-provider-webhook.service.ts`                        | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +5/-5 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  51 | `src/modules/tracking/tracking-publication.service.ts`                                       | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-2 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  52 | `src/modules/tracking/tracking.service.ts`                                                   | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +4/-6 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  53 | `src/modules/waitlist/waitlist.campaign.service.ts`                                          | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  54 | `src/modules/waitlist/waitlist.copy.ts`                                                      | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-12 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  55 | `src/modules/waitlist/waitlist.readiness.repository.ts`                                      | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-3 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  56 | `src/modules/waitlist/waitlist.registration.repository.ts`                                   | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +0/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  57 | `src/modules/waitlist/waitlist.schema-readiness.ts`                                          | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +13/-32 (12 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  58 | `src/modules/waitlist/waitlist.service.ts`                                                   | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +4/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  59 | `src/modules/waitlist/waitlist.settings.service.ts`                                          | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +76/-31 (14 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  60 | `src/modules/waitlist/waitlist.webhook.service.ts`                                           | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  61 | `tests/cashfree-payment.gateway.test.ts`                                                     | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +7/-9 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  62 | `tests/delivery.transitions.test.ts`                                                         | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=False; worktree modified=True / pre-existing=Yes (HEAD already unformatted) / formatting-only=YES / Phase28B-approved=YES          | `tracked-pre-existing-and-worktree-modified-unformatted` | +4/-12 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  63 | `tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json`                | `backend` / `B1` | `.json` / tracked=`False` | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  64 | `tests/helpers/in-memory-payment-repository.ts`                                              | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  65 | `tests/helpers/in-memory-provider-webhook-event-repository.ts`                               | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +5/-2 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  66 | `tests/helpers/in-memory-waitlist-campaign-repository.ts`                                    | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  67 | `tests/helpers/test-shiprocket-delivery-link-resolver.ts`                                    | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  68 | `tests/resend.client.test.ts`                                                                | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-6 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  69 | `tests/shiprocket-booking.test.ts`                                                           | `backend` / `B1` | `.ts` / tracked=`True`    | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +29/-25 (2 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  70 | `tests/waitlist.campaign.email.test.ts`                                                      | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-3 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  71 | `tests/waitlist.copy.test.ts`                                                                | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +2/-7 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  72 | `tests/waitlist.cross-application-policy-consistency.test.ts`                                | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +15/-37 (12 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  73 | `tests/waitlist.phase20b.email-normalization.test.ts`                                        | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +10/-7 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  74 | `tests/waitlist.phase21g.server-lifecycle.test.ts`                                           | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-4 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  75 | `tests/waitlist.policy-api.test.ts`                                                          | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +5/-3 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  76 | `tests/waitlist.policy.test.ts`                                                              | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-9 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  77 | `tests/waitlist.readiness.repository.test.ts`                                                | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +13/-18 (5 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  78 | `tests/waitlist.webhook.security.test.ts`                                                    | `backend` / `B1` | `.ts` / tracked=`False`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-10 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |

### E.3 Additional 28 unformatted approved files discovered by full scan

|   # | Path                                                                               | Repo/Group                 | Type / Tracked           | Applicable Prettier config / version                                                       | HEAD formatted? / Worktree modified? / Pre-existing? / Formatting-only? / Phase28B approved?                                                      | Failure classification                                   | Formatting diff (+/- lines, hunks) | Expected modification risk                                                              | Phase 28B blob integrity                                                          |
| --: | ---------------------------------------------------------------------------------- | -------------------------- | ------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
|   1 | `README.md`                                                                        | `backend` / `B2`           | `.md` / tracked=`True`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +9/-9 (2 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   2 | `docs/phase23f1-backend-git-release-source-recovery-report.md`                     | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +41/-31 (15 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   3 | `docs/phase23f2-migration-and-ci-release-integrity-report.md`                      | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +81/-81 (6 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   4 | `docs/phase23f3a-owner-approval-release-manifest-and-remediation-plan.md`          | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +557/-557 (12 hunk(s))             | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   5 | `docs/phase23f3b-approved-release-remediation-and-candidate-build-report.md`       | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +36/-36 (8 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   6 | `docs/phase25-controlled-local-end-to-end-verification-report.md`                  | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +47/-42 (10 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   7 | `docs/phase26-production-readiness-and-release-gate-audit-report.md`               | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +95/-91 (15 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   8 | `docs/phase26-release-readiness-baseline.md`                                       | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +5/-5 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|   9 | `docs/phase27-production-operations-and-release-runbook.md`                        | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +15/-15 (1 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  10 | `docs/phase27-release-blocker-remediation-and-production-readiness-report.md`      | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +85/-80 (12 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  11 | `docs/phase27-release-candidate-manifest.md`                                       | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +60/-60 (5 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  12 | `docs/phase28-controlled-release-candidate-and-ci-verification-report.md`          | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +803/-803 (12 hunk(s))             | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  13 | `docs/phase28-release-candidate-and-commit-approval-manifest.md`                   | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +16/-16 (3 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  14 | `docs/phase28a-owner-approval-and-safe-git-index-preparation-report.md`            | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1005/-986 (35 hunk(s))            | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  15 | `docs/phase28b-owner-decision-resolution-and-release-dependency-closure-report.md` | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1007/-988 (32 hunk(s))            | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  16 | `docs/phase3a-waitlist-registration-email-readiness-audit.md`                      | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +73/-73 (6 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  17 | `docs/phase3c-postgresql-development-database-readiness-report.md`                 | `backend` / `B2`           | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.8 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +49/-49 (7 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  18 | `docs/customer-waitlist-launch-announcement-visibility-audit.md`                   | `customer-platform` / `C2` | `.md` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +53/-53 (6 hunk(s))                | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  19 | `src/app/(admin)/provider-cost-review/page.tsx`                                    | `admin-panel` / `A1`       | `.tsx` / tracked=`False` | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  20 | `src/app/api/deliveries/[deliveryId]/cancel/route.ts`                              | `admin-panel` / `A1`       | `.ts` / tracked=`True`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  21 | `src/app/api/provider-cost/[bookingId]/detail/route.ts`                            | `admin-panel` / `A1`       | `.ts` / tracked=`True`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  22 | `src/app/api/provider-cost/[bookingId]/reconcile-statement/route.ts`               | `admin-panel` / `A1`       | `.ts` / tracked=`True`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  23 | `src/app/api/provider-cost/[bookingId]/resolve-hold/route.ts`                      | `admin-panel` / `A1`       | `.ts` / tracked=`True`   | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | HEAD formatted=True; worktree modified=True / pre-existing=No (HEAD formatted; worktree regression) / formatting-only=YES / Phase28B-approved=YES | `tracked-head-formatted-worktree-unformatted-regression` | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  24 | `src/app/api/provider-cost/review-queue/route.ts`                                  | `admin-panel` / `A1`       | `.ts` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  25 | `src/data/providerCostReviewTypes.ts`                                              | `admin-panel` / `A1`       | `.ts` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +3/-13 (3 hunk(s))                 | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  26 | `src/lib/bff/providerCostReviewHandlers.ts`                                        | `admin-panel` / `A1`       | `.ts` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  27 | `src/provider-cost-review/api.ts`                                                  | `admin-panel` / `A1`       | `.ts` / tracked=`False`  | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +1/-1 (1 hunk(s))                  | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |
|  28 | `src/provider-cost-review/index.tsx`                                               | `admin-panel` / `A1`       | `.tsx` / tracked=`False` | `.prettierrc` (semi, doubleQuote, tab2, trailingComma all, printWidth 88) / Prettier 3.9.6 | N/A (untracked) / pre-existing=N/A (new untracked file) / formatting-only=YES / Phase28B-approved=YES                                             | `untracked-new-unformatted`                              | +83/-34 (27 hunk(s))               | YES — Prettier output differs; automatic `prettier --write` would rewrite approved blob | MATCH — current worktree blob == Phase28B temp-index blob (formatted SHA differs) |

## F. Remediation Option Comparison

| Option                                                        | Integrity risk                                                                                                                                                                                                                    | Scope of changes                                                                                                                                                                                                               | Required approvals                                                                                                                                  | Testing effort                                                                                                                                                                                              | Reproducibility                                                                                                    | Impact on Phase 28B evidence                                                                                            | Compatibility with all 9 commits                                                                                | Assessment                                                                                                             |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **A — Preserve hooks and remediate formatting**               | Medium-High: changes approved blobs; risk hooks still run lint-staged stash/eslint fix; formatting must be proven no semantic change                                                                                              | 106 files if full scan applied (78 B1 + 28 extra across B2/C2/A1); `.husky` untouched                                                                                                                                          | Owner approval for formatting scope + renewed file-level approval; new temp-index blobs/manifests                                                   | Full candidate re-verification all repos: typecheck/lint/build/tests, DB replay/integration, hydration, audits; verify hooks no-op                                                                          | Deterministic pinned Prettier versions; re-verification required                                                   | **Invalidates Phase28B approval for all changed blobs** unless renewed                                                  | Possible only after renewal and hook no-op proof                                                                | Not recommended as least-controlled path; equivalent to C without explicit phase separation                            |
| **B — Make hooks validation-only**                            | Low for file integrity: no lint fixes/Prettier writes; removes lint-staged mutation/stash risk; but **fails current candidate** if Prettier `--check` runs on 106 unformatted files, so B alone cannot resume commits             | Modify tracked `.husky/pre-commit` in all 3 repos (outside 443 approved paths/nine groups): replace `npx lint-staged` with read-only staged-file `eslint` (no `--fix`) / `prettier --check` + keep Prisma/typecheck/test/build | Owner must authorize separate remediation phase/hook change (D4) and how hook change fits commit scope; no bypass                                   | Verify validation-only hook commands on candidate tree; format check fails until formatting remediation; full tests/build still run                                                                         | High reproducibility if exact script committed/approved; staged-file selection must handle deletions/ignored files | Does not change approved blobs by itself; preserves Phase28B evidence                                                   | Not sufficient alone because Prettier check fails 106 files; useful combined with C                             | Recommended only as optional hardening alongside C                                                                     |
| **C — Separate formatting remediation from commit execution** | Low-Medium: explicit, reviewable formatting-only diff; old Phase28B approval not reused for changed blobs; hooks remain original but formatting ensures Prettier writes no-op; verify eslint `--fix`/stash behavior before commit | New authorized remediation phase formats all 106 (or owner-approved subset) with pinned Prettier versions/config, no ESLint fix; regenerates blobs/temp indexes/manifests; then new controlled commit phase                    | Explicit owner approval for formatting scope (D2), renewed approval (D3 YES), identity (D5), hook strategy (D1/D4), final commit authorization (D6) | Full regression: candidate-only typecheck/lint/build/tests all repos, Backend Prisma validate/DB replay 38/38/checksum/integration 8/8, Customer hydration, audits, Prettier check; verify hooks/validation | Deterministic Prettier 3.9.8/3.9.6 + identical config; full diff review + re-verification reproducible             | Existing Phase28B blob approvals explicitly superseded only for changed files after new verification and owner approval | Compatible with all 9 commits after renewal and temp-index rebuild; preserves hooks and all validation commands | **RECOMMENDED** — safest evidence-preserving path; optionally pair with B to eliminate lint-staged mutation/stash risk |
| **D — Retain hooks and find another safe procedure**          | High / not found: running original hooks inevitably mutates 106 approved files; isolated copy still mutates staged content or requires bypass                                                                                     | No verified scope; would require hook bypass or unapproved filesystem virtualization                                                                                                                                           | Would conflict with restrictions 15–17 (no bypass/skip/HUSKY=0) unless owner changes rules                                                          | Unbounded                                                                                                                                                                                                   | No reproducible safe procedure demonstrated                                                                        | Cannot preserve Phase28B blobs                                                                                          | No                                                                                                              | **Not viable under current restrictions**                                                                              |

**Option B exact proposed hook changes (assessment only, not applied):** For each repo edit tracked `.husky/pre-commit` in a separately owner-authorized phase to remove `npx lint-staged` and run validation-only equivalents on staged files (never mutate), e.g. Backend: compute staged added/modified/renamed files from `git diff --cached --name-only --diff-filter=ACMR`; run `npx eslint` (no `--fix`) on staged JS/TS; run `npx prettier --check` on staged JS/TS/JSON/MD; retain `npm run prisma:validate`, `npm run typecheck`, `npm run test`, `npm run build`. Customer/Admin: same staged `eslint`/`prettier --check` (include CSS in Prettier patterns) plus `typecheck`, `test`, `build`; no `prisma` command. This preserves all validation categories but requires formatting remediation first because current 106 files fail `prettier --check`; it also still runs tests/build per commit (ignored artifact writes). Exact file edit would be outside the nine approved groups and require explicit owner-approved handling (separate commit or temporary controlled change restored byte-identically; owner decision).
**Option C expected changes/requirement detail:** format only the 106 identified approved files (Backend 78 B1 + 17 B2; Customer 1 C2; Admin 10 A1) with pinned Prettier versions 3.9.8/3.9.6 and existing config; no source/logic edits by hand; review generated diffs (formatting-only; aggregate 78 B1 +443/-517, plus extra 28); verify no CRLF/version/config change; regenerate new temp-index blobs for all affected approved paths; update Phase28B-equivalent manifest/allowlists and record old/new SHA-256 per changed file; rerun full candidate-only verification across all 3 repos including Prisma validate, fresh disposable PostgreSQL replay 38/38 + checksum + recovery integration 8/8, Backend full/waitlist/recovery tests, Customer full/waitlist/hydration, Admin full/waitlist/recovery/settings/auth, typecheck/lint/build/Prettier/audits, lockfile install checks; renew owner approval for changed blobs; then resume Phase28C commits using fresh temp indexes with hooks enabled (and optionally validation-only hooks per B).

## G. Git Identity Investigation

- **Backend:** local and global `user.name`/`user.email` are unset (`git var GIT_AUTHOR_IDENT` fails rc=128 "Author identity unknown"). Recent 5 commits (`fbc5ffd`, `035777f`, `eff7f75`, `637b979`, `5864426`) consistently have author and committer identity `neetincodedrill <neetinnegi.codedrill@gmail.com>`. Existing history demonstrates consistent author/committer metadata, but Phase28D does not auto-select identity as approved; owner confirmation required (D5).
- **Customer Platform:** local `.git/config` configures `user.name=duut`, `user.email=duut04@gmail.com`; global unset. Last 4 commits use `duut <duut04@gmail.com>` author/committer; fifth older commit uses `neetincodedrill <neetinnegi.codedrill@gmail.com>`. No config changed.
- **Admin Panel:** local config configures `duut <duut04@gmail.com>`; global unset; recent 5 commits all have author and committer `neetincodedrill <neetinnegi.codedrill@gmail.com>` (history differs from local config). Owner must confirm whether future Admin commits should use local config identity or an explicit one-shot identity; no assumption made.
- **One-shot environment mechanism verified read-only:** with `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL` set from Backend existing HEAD author metadata in a single process, `git var GIT_AUTHOR_IDENT` and `git var GIT_COMMITTER_IDENT` both exit 0 and return the env identity; local/global config remained UNSET; no commit was created/tested. This confirms environment-scoped variables override missing identity for an individual Git process without modifying config. Proposed future procedure (subject to owner confirmation of exact values for D5): pass the four variables only on the `git commit` invocation environment (never `git config` writes, never shell profile edits), then verify each created commit with `git log -1 --format='%an <%ae> | %cn <%ce>'` equals approved identity. Do not hardcode/invent identities; use owner-confirmed values.
- **Identity blocker count:** 1 primary missing-config blocker (Backend); also Admin config/history mismatch requires explicit confirmation. No commit identity was modified or used.

## H. Phase 28B Integrity Verification

- Groups and files verified against Phase28B report Section 15: **9 groups / 443 approved paths** exactly (`A1 126`, `A2 3`, `A3 1`, `C1 49`, `C2 6`, `C3 1`, `B1 232`, `B2 24`, `B3 1`). No duplicates, no missing/extra paths; report parsing matched Phase28B approved-required allowlists exactly.
- **Blob integrity:** using isolated Phase28B temporary indexes (`/tmp/opencode/phase28b/tmp-indexes/`): **443/443 match** — 438 present approved files are byte-identical to Phase28B temp-index blobs; 5 Backend operational-polling paths are absent in both Phase28B temp index and worktree (intentional deletions); 0 mismatches. Worktree approved contents unchanged since Phase 28B; no Phase 28C/28D modification of approved files.
- **No repository baseline discrepancy:** branches/HEAD/index hashes/tags/remotes match Phase28B/28C; Phase28C report remains untracked in Backend as expected; Phase28D report is new untracked after baseline. No commits created; no approved content altered.
- **Approval preservation rule:** if formatting remediation is authorized, any changed file content cannot reuse existing Phase28B approval evidence; new temporary-index blobs, updated release manifests/allowlists, full re-verification, and renewed owner approval are required before commits (D3 default YES).

## Required Validation Matrix

| Validation                    | Backend                                                                                                                                                     | Customer                                                                                                            | Admin                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Git baseline                  | PASS — root/branch/HEAD/index hash/remote/tag/hook path match Phase 28C; only expected untracked Phase 28C report delta                                     | PASS — match Phase 28C; unchanged                                                                                   | PASS — match Phase 28C; unchanged                                                                                             |
| Hook configuration inspected  | PASS — core.hooksPath `.husky/_`; pre-commit chain + commands inspected                                                                                     | PASS — same hook architecture; command chain inspected                                                              | PASS — same hook architecture; command chain inspected                                                                        |
| Hook mutation risk identified | PASS — lint-staged eslint --fix/prettier --write + backup stash; 95 unformatted approved files matched                                                      | PASS — lint-staged + stash; 1 unformatted approved doc matched                                                      | PASS — lint-staged + stash; 10 unformatted approved files matched                                                             |
| Formatting behavior inspected | PASS — 78 B1 + 17 B2 files analyzed; config/version/HEAD/CRLF/blob match and in-memory formatting diff verified                                             | PASS — 1 C2 doc fails Prettier; all C1/C3 pass                                                                      | PASS — 10 A1 provider-cost files fail Prettier; all other approved files pass                                                 |
| Test behavior inspected       | PASS — hook runs `npm run test` (vitest run); Phase 28B candidate tests 242 files (236 passed/6 skipped) / 1667 tests (1637 passed/30 skipped); no auto-fix | PASS — hook runs `npm run test`; Phase 28B candidate 50/253 passed                                                  | PASS — hook runs `npm run test`; Phase 28B candidate 29/276 passed                                                            |
| Build behavior inspected      | PASS — hook runs prisma generate + tsc; writes ignored node_modules/@prisma and dist; Phase 28B candidate build passed                                      | PASS — hook runs next build; writes ignored .next/next-env.d.ts; Phase 28B candidate build passed                   | PASS — hook runs next build; writes ignored .next/next-env.d.ts; Phase 28B candidate build passed; clean CI-like build passed |
| Secret inspection             | PASS — approved manifest excludes .env/local secrets; Phase28B scan 0 real secret hits except deterministic test fixtures; env hash unchanged               | PASS — .env.local/R2 secrets excluded; no sensitive matches; env hash unchanged                                     | PASS — .env.local/admin credentials excluded; no sensitive matches; env hash unchanged                                        |
| Git identity assessment       | PASS — local/global config unset; history consistent author/committer; one-shot env override verified read-only; owner confirmation D5 required             | PASS — local config configured; recent history matches; one older commit differs; owner confirmation D5 recommended | PASS — local config differs from recent history; owner confirmation D5 required                                               |
| Phase 28B integrity           | PASS — 9 groups/443 paths; 232+24+1 B files exact; 0 mismatches                                                                                             | PASS — 49+6+1 C files exact; 0 mismatches                                                                           | PASS — 126+3+1 A files exact; 0 mismatches                                                                                    |

Note: Phase 28D did not execute hooks, tests, or builds (assessment-only; prior Phase 28B evidence verified hook command definitions and inspection of configs); no mutating validation was performed.

## I. Owner Decision Checklist

All decisions below are **PENDING — no approval inferred**.

- [ ] **D1 — Hook strategy:** which remediation option is authorized? Evaluate/recommend Option C (separate formatting remediation + full re-verification + renewed approval), optionally combined with Option B validation-only hooks. Options A/B/D alone have limitations documented in Section F. **Owner decision required.**
- [ ] **D2 — Formatting scope:** is formatting remediation authorized for the identified Backend files? Phase 28D expanded the affected scope to **106 approved files**: 78 Backend B1 + 17 Backend B2 + 1 Customer C2 + 10 Admin A1. Recommend authorizing all 106 to prevent hook mutation across all commits; owner must confirm exact scope (formatting only with pinned Prettier versions/config, no lint fixes). **Owner decision required.**
- [ ] **D3 — Approval renewal:** if any approved file changes, is renewed release-candidate verification required? Recommended default **YES** — all changed blobs require new temp-index identities, updated manifest/allowlists, full candidate-only regression (tests/typecheck/lint/build/Prisma/DB/hydration/audits/Prettier check), and renewed owner approval before Phase 28C resumes. **Owner decision required; default YES.**
- [ ] **D4 — Hook configuration:** is a separate validation-only hook remediation phase authorized? If yes, exact change is replacing `npx lint-staged` (mutating fix/write/stash) with staged-file read-only `eslint` (no `--fix`) + `prettier --check`, keeping Prisma/typecheck/test/build; `.husky/pre-commit` is tracked but outside the 443 approved paths, so owner must also authorize how its change is handled (separate approved commit or controlled temporary edit restored byte-identically). **Owner decision required.**
- [ ] **D5 — Backend identity:** confirm exact approved author and committer names/emails for all three repositories; for Backend, permit one-shot environment-scoped `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL` on commit invocation only (no Git config writes), using owner-confirmed values (existing history identity is evidence only, not auto-approved). Confirm whether Customer/Admin should use local config identity (`duut <duut04@gmail.com>`) or explicit env identity matching history. **Owner decision required.**
- [ ] **D6 — Future commit execution:** confirm whether Phase 28C may resume after all approved remediation, verification gates, renewed approval, and identity decisions pass. **Owner decision required; not yet authorized for Phase 28D/28E without completion of gates.**

## J. Final Recommendation

**Recommended next phase: a separately owner-authorized remediation phase following Option C (with optional Option B validation-only hook hardening).** It should: (1) format the 106 identified approved files using pinned repo Prettier versions/config only, with no lint fixes or manual edits; (2) review/record every formatted blob change relative to Phase 28B, confirming formatting-only diffs, then rebuild isolated temporary indexes/manifests; (3) rerun complete candidate-only regression verification for Backend, Customer and Admin (typecheck/lint/Prettier/build/tests, waitlist/recovery/auth/settings, fresh disposable PG replay 38/38 with checksum comparison and recovery integration 8/8, hydration, audits, lockfile install); (4) obtain renewed owner approval for all changed blobs and decide D4 validation-only hooks to eliminate lint-staged mutation/stash risk; (5) confirm D5 identities and D6 commit authorization; (6) only then resume the nine approved local commits with exact temp indexes and hooks enabled (no skipping). This path preserves the integrity and auditability of the Phase 28B approval evidence, avoids unauthorized source modifications or hook bypasses, and makes the nine commits reproducible. No commits were created in Phase 28D.

## Appendix A — File Manifest Integrity Summary (Phase 28B groups)

| Group     | Repo                | Approved files | Present matching blobs | Intentional deletions | Mismatches |
| --------- | ------------------- | -------------: | ---------------------: | --------------------: | ---------: |
| `B1`      | `backend`           |            232 |                    227 |                     5 |          0 |
| `B2`      | `backend`           |             24 |                     24 |                     0 |          0 |
| `B3`      | `backend`           |              1 |                      1 |                     0 |          0 |
| `C1`      | `customer-platform` |             49 |                     49 |                     0 |          0 |
| `C2`      | `customer-platform` |              6 |                      6 |                     0 |          0 |
| `C3`      | `customer-platform` |              1 |                      1 |                     0 |          0 |
| `A1`      | `admin-panel`       |            126 |                    126 |                     0 |          0 |
| `A2`      | `admin-panel`       |              3 |                      3 |                     0 |          0 |
| `A3`      | `admin-panel`       |              1 |                      1 |                     0 |          0 |
| **Total** |                     |        **443** |                **438** |                 **5** |      **0** |

No approved file was modified, staged, unstaged, formatted, or committed in Phase 28D. This Phase 28D report itself is untracked and outside the nine approved commit groups.

## Appendix B — Exact In-Memory Prettier Formatting Diffs for all 78 Backend B1 Files (not applied)

These unified diffs were generated in memory/temporary files by comparing approved worktree content with Prettier 3.9.8 output using the repo `.prettierrc`. No repository file was modified. They document exact formatting differences for every one of the 78 files; all are formatting-only re-renders and would change the approved blob if applied.

### B.1 `src/config/logger.ts`

```diff
diff --git aa/src/config/logger.ts bb/src/config/logger.ts
index 9c9c400..0527e3e 100644
--- aa/src/config/logger.ts
+++ bb/src/config/logger.ts
@@ -15,7 +15,5 @@ export const SAFE_LOG_HOOKS: NonNullable<LoggerOptions["hooks"]> = {
 };

-export function buildLoggerOptions(overrides?: {
-  level?: string;
-}): LoggerOptions {
+export function buildLoggerOptions(overrides?: { level?: string }): LoggerOptions {
   const defaultLevel =
     env.NODE_ENV === "test"
```

### B.2 `src/infrastructure/email/email.service.ts`

```diff
diff --git aa/src/infrastructure/email/email.service.ts bb/src/infrastructure/email/email.service.ts
index d82e943..eafea70 100644
--- aa/src/infrastructure/email/email.service.ts
+++ bb/src/infrastructure/email/email.service.ts
@@ -6,8 +6,5 @@ import { ErrorCodes } from "../../core/errors/error-codes.js";
 import { EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES } from "../../modules/auth/auth.constants.js";
 import { emailDomain } from "../../modules/auth/auth.crypto.js";
-import {
-  normalizeResendProviderMessageId,
-  sendWithResend,
-} from "./resend.client.js";
+import { normalizeResendProviderMessageId, sendWithResend } from "./resend.client.js";
 import { EmailDeliveryError } from "./email-delivery.error.js";
 import {
```

### B.3 `src/infrastructure/email/templates/waitlist-campaign-email.ts`

```diff
diff --git aa/src/infrastructure/email/templates/waitlist-campaign-email.ts bb/src/infrastructure/email/templates/waitlist-campaign-email.ts
index 5af1af9..8da9655 100644
--- aa/src/infrastructure/email/templates/waitlist-campaign-email.ts
+++ bb/src/infrastructure/email/templates/waitlist-campaign-email.ts
@@ -23,10 +23,5 @@ export function buildWaitlistCampaignEmail(input: {
   promotionEndsAt?: Date | string | null;
 }): WaitlistCampaignEmailContent {
-  const {
-    appName,
-    campaignName,
-    promotionStartsAt,
-    promotionEndsAt,
-  } = input;
+  const { appName, campaignName, promotionStartsAt, promotionEndsAt } = input;
   const subject = input.subject;
   const normalizedBody = input.body.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
```

### B.4 `src/modules/admin-finance/admin-finance.operator-test-scope.ts`

```diff
diff --git aa/src/modules/admin-finance/admin-finance.operator-test-scope.ts bb/src/modules/admin-finance/admin-finance.operator-test-scope.ts
index 4e83a6b..0b2bcde 100644
--- aa/src/modules/admin-finance/admin-finance.operator-test-scope.ts
+++ bb/src/modules/admin-finance/admin-finance.operator-test-scope.ts
@@ -47,3 +47,3 @@ export function mergeRefundWhere(
   }
   return { AND: [base, testFilter] };
-}
\ No newline at end of file
+}
```

### B.5 `src/modules/admin-finance/admin-finance.repository.ts`

```diff
diff --git aa/src/modules/admin-finance/admin-finance.repository.ts bb/src/modules/admin-finance/admin-finance.repository.ts
index bdf0cde..e09dcfe 100644
--- aa/src/modules/admin-finance/admin-finance.repository.ts
+++ bb/src/modules/admin-finance/admin-finance.repository.ts
@@ -282,32 +282,32 @@ export class AdminFinanceRepository {
     const paymentWhere: Prisma.PaymentWhereInput = mergePaymentWhere(
       window
-      ? {
-          OR: [
-            { paidAt: { gte: window.from, lt: window.toExclusive } },
-            {
-              refunds: {
-                some: {
-                  OR: [
-                    {
-                      status: "SUCCESS",
-                      processedAt: { gte: window.from, lt: window.toExclusive },
-                    },
-                    {
-                      requestedAt: { gte: window.from, lt: window.toExclusive },
-                    },
-                  ],
+        ? {
+            OR: [
+              { paidAt: { gte: window.from, lt: window.toExclusive } },
+              {
+                refunds: {
+                  some: {
+                    OR: [
+                      {
+                        status: "SUCCESS",
+                        processedAt: { gte: window.from, lt: window.toExclusive },
+                      },
+                      {
+                        requestedAt: { gte: window.from, lt: window.toExclusive },
+                      },
+                    ],
+                  },
                 },
               },
-            },
-            {
-              ledger: {
-                some: {
-                  createdAt: { gte: window.from, lt: window.toExclusive },
+              {
+                ledger: {
+                  some: {
+                    createdAt: { gte: window.from, lt: window.toExclusive },
+                  },
                 },
               },
-            },
-          ],
-        }
-      : {},
+            ],
+          }
+        : {},
       scope,
     );
```

### B.6 `src/modules/admin-finance/admin-finance.service.ts`

```diff
diff --git aa/src/modules/admin-finance/admin-finance.service.ts bb/src/modules/admin-finance/admin-finance.service.ts
index 71b288e..d9817cb 100644
--- aa/src/modules/admin-finance/admin-finance.service.ts
+++ bb/src/modules/admin-finance/admin-finance.service.ts
@@ -19,5 +19,8 @@ import type {
   ListRefundsQuery,
 } from "./admin-finance.schema.js";
-import { parseFinanceReportingScope, toFinanceWindowDto } from "./admin-finance.schema.js";
+import {
+  parseFinanceReportingScope,
+  toFinanceWindowDto,
+} from "./admin-finance.schema.js";
 import { buildFinanceTimeseries } from "./admin-finance.timeseries.js";
 import type {
```

### B.7 `src/modules/booking/booking-provider-cost-admin.refund.ts`

```diff
diff --git aa/src/modules/booking/booking-provider-cost-admin.refund.ts bb/src/modules/booking/booking-provider-cost-admin.refund.ts
index 35df3a5..a1dfaca 100644
--- aa/src/modules/booking/booking-provider-cost-admin.refund.ts
+++ bb/src/modules/booking/booking-provider-cost-admin.refund.ts
@@ -3,10 +3,5 @@ import type { PaymentDto, RefundDto } from "../payment/payment.types.js";

 export type ProviderCostReviewRefundDisplayState =
-  | "COMPLETE"
-  | "PENDING"
-  | "FAILED"
-  | "NOT_APPLICABLE"
-  | "NO_RECORD"
-  | "NO_PAYMENT";
+  "COMPLETE" | "PENDING" | "FAILED" | "NOT_APPLICABLE" | "NO_RECORD" | "NO_PAYMENT";

 export type ProviderCostReviewRefundSnapshot = {
@@ -42,7 +37,7 @@ function mapRefundSnapshot(refund: RefundDto): ProviderCostReviewRefundSnapshot
   const failureDetail =
     refund.status === "FAILED"
-      ? refund.reason ?? refund.reasonCode ?? "Refund failed."
+      ? (refund.reason ?? refund.reasonCode ?? "Refund failed.")
       : refund.status === "PENDING" || refund.status === "REQUESTED"
-        ? refund.reason ?? "Refund is pending at the payment gateway."
+        ? (refund.reason ?? "Refund is pending at the payment gateway.")
         : null;

@@ -151,3 +146,3 @@ export function mapProviderCostReviewCustomerRefund(input: {
       "Shiprocket wallet / Passbook freight credits are provider-side only and are not shown here. Customer Cashfree refunds are tracked separately.",
   };
-}
\ No newline at end of file
+}
```

### B.8 `src/modules/booking/booking-provider-cost-admin.review.ts`

```diff
diff --git aa/src/modules/booking/booking-provider-cost-admin.review.ts bb/src/modules/booking/booking-provider-cost-admin.review.ts
index 1d8980e..5c96446 100644
--- aa/src/modules/booking/booking-provider-cost-admin.review.ts
+++ bb/src/modules/booking/booking-provider-cost-admin.review.ts
@@ -45,5 +45,7 @@ function readMetaString(
 }

-function decimalToNumber(value: Prisma.Decimal | number | null | undefined): number | null {
+function decimalToNumber(
+  value: Prisma.Decimal | number | null | undefined,
+): number | null {
   if (value == null) return null;
   if (typeof value === "number") return Number.isFinite(value) ? value : null;
@@ -62,5 +64,9 @@ function buildBaseWhere(): Prisma.ProviderBookingWhereInput {
         AND: [
           { status: "BOOKED" },
-          { absorptionDecision: { in: ["ABSORBED", "RECONCILED", "PENDING_CHARGE", "HOLD"] } },
+          {
+            absorptionDecision: {
+              in: ["ABSORBED", "RECONCILED", "PENDING_CHARGE", "HOLD"],
+            },
+          },
         ],
       },
@@ -78,8 +84,5 @@ function filterWhere(
     case "on_hold":
       return {
-        AND: [
-          base,
-          { OR: [{ status: "HOLD" }, { absorptionDecision: "HOLD" }] },
-        ],
+        AND: [base, { OR: [{ status: "HOLD" }, { absorptionDecision: "HOLD" }] }],
       };
     case "cancel_processing":
@@ -98,5 +101,8 @@ function filterWhere(
           {
             OR: [
-              { status: "BOOKED", absorptionDecision: { in: ["ABSORBED", "RECONCILED"] } },
+              {
+                status: "BOOKED",
+                absorptionDecision: { in: ["ABSORBED", "RECONCILED"] },
+              },
             ],
           },
@@ -251,11 +257,18 @@ export async function listProviderCostReviewFromDb(input: {
   page: number;
   limit: number;
-}): Promise<{ items: ProviderBookingDto[]; deliveryById: Map<string, {
-  id: string;
-  reference: string;
-  status: DeliveryStatus;
-  createdAt: Date;
-  updatedAt: Date;
-}>; total: number }> {
+}): Promise<{
+  items: ProviderBookingDto[];
+  deliveryById: Map<
+    string,
+    {
+      id: string;
+      reference: string;
+      status: DeliveryStatus;
+      createdAt: Date;
+      updatedAt: Date;
+    }
+  >;
+  total: number;
+}> {
   const db = getPrismaClient();
   const where = filterWhere(input.filter);
@@ -283,11 +296,14 @@ export async function listProviderCostReviewFromDb(input: {
   ]);

-  const deliveryById = new Map<string, {
-    id: string;
-    reference: string;
-    status: DeliveryStatus;
-    createdAt: Date;
-    updatedAt: Date;
-  }>();
+  const deliveryById = new Map<
+    string,
+    {
+      id: string;
+      reference: string;
+      status: DeliveryStatus;
+      createdAt: Date;
+      updatedAt: Date;
+    }
+  >();

   const items: ProviderBookingDto[] = [];
@@ -420,3 +436,3 @@ export function buildProviderCostAdminActions(input: {
     adminCancel,
   };
-}
\ No newline at end of file
+}
```

### B.9 `src/modules/booking/booking-provider-cost-admin.service.ts`

```diff
diff --git aa/src/modules/booking/booking-provider-cost-admin.service.ts bb/src/modules/booking/booking-provider-cost-admin.service.ts
index 831ce9e..aba3ad6 100644
--- aa/src/modules/booking/booking-provider-cost-admin.service.ts
+++ bb/src/modules/booking/booking-provider-cost-admin.service.ts
@@ -2,8 +2,5 @@ import { AppError } from "../../core/errors/app-error.js";
 import { ErrorCodes } from "../../core/errors/error-codes.js";
 import { logger } from "../../config/logger.js";
-import {
-  bookingRepository,
-  type IBookingRepository,
-} from "./booking.repository.js";
+import { bookingRepository, type IBookingRepository } from "./booking.repository.js";
 import {
   appendProviderCostAudit,
@@ -102,7 +99,6 @@ export class BookingProviderCostAdminService {
     }

-    const processing = await this.cancellationRepo.findProcessingByDeliveryId(
-      deliveryId,
-    );
+    const processing =
+      await this.cancellationRepo.findProcessingByDeliveryId(deliveryId);
     if (processing) {
       throw new AppError(
@@ -241,6 +237,5 @@ export class BookingProviderCostAdminService {
         providerTimestamp: point.providerTimestamp?.toISOString() ?? null,
         source: point.source,
-        preConfirmationObservation:
-          point.metadata?.preConfirmationObservation === true,
+        preConfirmationObservation: point.metadata?.preConfirmationObservation === true,
         trackingUrl: point.trackingUrl,
       }),
@@ -314,8 +309,11 @@ export class BookingProviderCostAdminService {
     }
     if (booking.providerCode !== "SHIPROCKET") {
-      throw new AppError("Provider cost reconciliation is only supported for Shiprocket.", {
-        statusCode: 422,
-        code: ErrorCodes.VALIDATION_ERROR,
-      });
+      throw new AppError(
+        "Provider cost reconciliation is only supported for Shiprocket.",
+        {
+          statusCode: 422,
+          code: ErrorCodes.VALIDATION_ERROR,
+        },
+      );
     }
```

### B.10 `src/modules/booking/booking-provider-cost-admin.types.ts`

```diff
diff --git aa/src/modules/booking/booking-provider-cost-admin.types.ts bb/src/modules/booking/booking-provider-cost-admin.types.ts
index b7a7b59..f41a48d 100644
--- aa/src/modules/booking/booking-provider-cost-admin.types.ts
+++ bb/src/modules/booking/booking-provider-cost-admin.types.ts
@@ -19,6 +19,5 @@ export const PROVIDER_COST_REVIEW_FILTERS = [
 ] as const;

-export type ProviderCostReviewFilter =
-  (typeof PROVIDER_COST_REVIEW_FILTERS)[number];
+export type ProviderCostReviewFilter = (typeof PROVIDER_COST_REVIEW_FILTERS)[number];

 export type ProviderCostReviewTrackingSnapshot = {
@@ -130,3 +129,3 @@ export type ProviderCostReviewQueueResponse = {
   filter: ProviderCostReviewFilter;
   absorptionCapInr: number | null;
-};
\ No newline at end of file
+};
```

### B.11 `src/modules/booking/booking.provider-cost.ts`

```diff
diff --git aa/src/modules/booking/booking.provider-cost.ts bb/src/modules/booking/booking.provider-cost.ts
index c97dc06..a346e77 100644
--- aa/src/modules/booking/booking.provider-cost.ts
+++ bb/src/modules/booking/booking.provider-cost.ts
@@ -165,6 +165,8 @@ export function appendProviderCostAudit(
   const prior = Array.isArray(existing)
     ? (existing as ProviderCostAuditEntry[])
-    : existing && typeof existing === "object" && Array.isArray((existing as { entries?: unknown }).entries)
-      ? ((existing as { entries: ProviderCostAuditEntry[] }).entries)
+    : existing &&
+        typeof existing === "object" &&
+        Array.isArray((existing as { entries?: unknown }).entries)
+      ? (existing as { entries: ProviderCostAuditEntry[] }).entries
       : [];
   return [...prior, entry];
```

### B.12 `src/modules/booking/booking.repository.ts`

```diff
diff --git aa/src/modules/booking/booking.repository.ts bb/src/modules/booking/booking.repository.ts
index 9e56875..4a31cc4 100644
--- aa/src/modules/booking/booking.repository.ts
+++ bb/src/modules/booking/booking.repository.ts
@@ -356,5 +356,7 @@ export class PrismaBookingRepository implements IBookingRepository {
             : undefined,
         absorbedAmount:
-          input.absorbedAmount !== undefined ? toDecimal(input.absorbedAmount) : undefined,
+          input.absorbedAmount !== undefined
+            ? toDecimal(input.absorbedAmount)
+            : undefined,
         providerCostSource: input.providerCostSource,
         providerCostVerifiedAt: input.providerCostVerifiedAt,
@@ -416,3 +418,2 @@ export class PrismaBookingRepository implements IBookingRepository {

 export const bookingRepository = new PrismaBookingRepository();
-
```

### B.13 `src/modules/booking/booking.service.ts`

```diff
diff --git aa/src/modules/booking/booking.service.ts bb/src/modules/booking/booking.service.ts
index b66ebc9..1e93bf5 100644
--- aa/src/modules/booking/booking.service.ts
+++ bb/src/modules/booking/booking.service.ts
@@ -617,9 +617,5 @@ export class BookingService {
     let bookedCurrency = input.resolved.bookedCurrency;
     let absorptionDecision = null as
-      | "PENDING_CHARGE"
-      | "ABSORBED"
-      | "HOLD"
-      | "RECONCILED"
-      | null;
+      "PENDING_CHARGE" | "ABSORBED" | "HOLD" | "RECONCILED" | null;
     let providerCostVariance: number | null = null;
     let absorbedAmount: number | null = null;
@@ -635,6 +631,5 @@ export class BookingService {

     if (status === "BOOKED" && input.booking.providerCode === "SHIPROCKET") {
-      const quoted =
-        input.booking.quotedAmount ?? input.booking.quoteSnapshot.amount;
+      const quoted = input.booking.quotedAmount ?? input.booking.quoteSnapshot.amount;
       const metaSource = input.resolved.metadata?.shiprocketProviderCostSource;
       const costSource =
@@ -885,7 +880,8 @@ export class BookingService {
       });
     } catch (error) {
-      const target = error instanceof Prisma.PrismaClientKnownRequestError
-        ? error.meta?.target
-        : undefined;
+      const target =
+        error instanceof Prisma.PrismaClientKnownRequestError
+          ? error.meta?.target
+          : undefined;
       const isUniqueKeyViolation =
         error instanceof Prisma.PrismaClientKnownRequestError &&
```

### B.14 `src/modules/cancellation/cancellation.eligibility.ts`

```diff
diff --git aa/src/modules/cancellation/cancellation.eligibility.ts bb/src/modules/cancellation/cancellation.eligibility.ts
index a403580..2f79691 100644
--- aa/src/modules/cancellation/cancellation.eligibility.ts
+++ bb/src/modules/cancellation/cancellation.eligibility.ts
@@ -2,14 +2,10 @@ import type { DeliveryStatus, ProviderBookingStatus, UserRole } from "@prisma/cl
 import type { ProviderWithRelations } from "../provider/provider.repository.js";
 import { providerAdapterRegistry } from "../provider/adapters/provider-adapter-registry.js";
-import {
-  operationRequiresCapability,
-} from "../provider/adapters/provider-adapter.capabilities.js";
+import { operationRequiresCapability } from "../provider/adapters/provider-adapter.capabilities.js";
 import { CANCELLABLE_DELIVERY_STATUSES } from "../delivery/delivery.transitions.js";
 import { SHIPROCKET_PROVIDER_CODE } from "../provider/adapters/shiprocket/shiprocket.constants.js";

 export type CancellationEligibilityPath =
-  | "PRE_BOOKING_LOCAL"
-  | "PROVIDER_BOOKED"
-  | "ADMIN_POST_AWB_COST_HOLD";
+  "PRE_BOOKING_LOCAL" | "PROVIDER_BOOKED" | "ADMIN_POST_AWB_COST_HOLD";

 export type CancellationEligibilityResult = {
@@ -74,9 +70,5 @@ export function canCancelWithBooking(input: {
   }

-  const preBooking: DeliveryStatus[] = [
-    "CREATED",
-    "ORCHESTRATING",
-    "OPTION_READY",
-  ];
+  const preBooking: DeliveryStatus[] = ["CREATED", "ORCHESTRATING", "OPTION_READY"];
   if (preBooking.includes(input.deliveryStatus)) {
     return { allowed: true, localOnly: true, path: "PRE_BOOKING_LOCAL" };
```

### B.15 `src/modules/cancellation/cancellation.service.ts`

```diff
diff --git aa/src/modules/cancellation/cancellation.service.ts bb/src/modules/cancellation/cancellation.service.ts
index 5237859..f033ad9 100644
--- aa/src/modules/cancellation/cancellation.service.ts
+++ bb/src/modules/cancellation/cancellation.service.ts
@@ -143,5 +143,8 @@ export class CancellationService {
     }

-    if (eligibility.path === "ADMIN_POST_AWB_COST_HOLD" && delivery.status !== "BOOKING") {
+    if (
+      eligibility.path === "ADMIN_POST_AWB_COST_HOLD" &&
+      delivery.status !== "BOOKING"
+    ) {
       throw new AppError("Delivery cannot be cancelled.", {
         statusCode: 422,
@@ -194,7 +197,8 @@ export class CancellationService {
       });
     } catch (error) {
-      const target = error instanceof Prisma.PrismaClientKnownRequestError
-        ? error.meta?.target
-        : undefined;
+      const target =
+        error instanceof Prisma.PrismaClientKnownRequestError
+          ? error.meta?.target
+          : undefined;
       const targetText = Array.isArray(target)
         ? target.join(",")
```

### B.16 `src/modules/delivery/delivery.transitions.ts`

```diff
diff --git aa/src/modules/delivery/delivery.transitions.ts bb/src/modules/delivery/delivery.transitions.ts
index a049804..a908780 100644
--- aa/src/modules/delivery/delivery.transitions.ts
+++ bb/src/modules/delivery/delivery.transitions.ts
@@ -1,9 +1,5 @@
 import type { DeliveryStatus } from "@prisma/client";

-const TERMINAL_STATUSES = new Set<DeliveryStatus>([
-  "DELIVERED",
-  "CANCELLED",
-  "FAILED",
-]);
+const TERMINAL_STATUSES = new Set<DeliveryStatus>(["DELIVERED", "CANCELLED", "FAILED"]);

 const ALLOWED_TRANSITIONS: Partial<Record<DeliveryStatus, DeliveryStatus[]>> = {
```

### B.17 `src/modules/operations/operational-context.ts`

```diff
diff --git aa/src/modules/operations/operational-context.ts bb/src/modules/operations/operational-context.ts
index 62db75e..6a2c35e 100644
--- aa/src/modules/operations/operational-context.ts
+++ bb/src/modules/operations/operational-context.ts
@@ -77,9 +77,7 @@ export async function requireTrackableProviderBooking(
     }

-    return latest.providerOrderId
-      ? latest
-      : { ...latest, providerOrderId };
+    return latest.providerOrderId ? latest : { ...latest, providerOrderId };
   }

   return requireBookedProviderBooking(deliveryId, bookingRepo);
-}
\ No newline at end of file
+}
```

### B.18 `src/modules/operations/scheduled-job.lock.ts`

```diff
diff --git aa/src/modules/operations/scheduled-job.lock.ts bb/src/modules/operations/scheduled-job.lock.ts
index a63ccb2..5d6e4aa 100644
--- aa/src/modules/operations/scheduled-job.lock.ts
+++ bb/src/modules/operations/scheduled-job.lock.ts
@@ -9,8 +9,5 @@ export const DEFAULT_SCHEDULED_JOB_LEASE_MS = 15 * 60 * 1000;
 export interface IScheduledJobLock {
   /** Returns a release function when this caller owns `jobName`, else null. */
-  tryAcquire(
-    jobName: string,
-    leaseMs?: number,
-  ): Promise<(() => Promise<void>) | null>;
+  tryAcquire(jobName: string, leaseMs?: number): Promise<(() => Promise<void>) | null>;
 }

@@ -71,8 +68,5 @@ export class DatabaseScheduledJobLock implements IScheduledJobLock {
     } catch (error) {
       this.inFlight.delete(jobName);
-      logger.error(
-        { jobName, err: error },
-        "scheduled_job_claim_acquire_failed",
-      );
+      logger.error({ jobName, err: error }, "scheduled_job_claim_acquire_failed");
       throw error;
     }
@@ -91,8 +85,5 @@ export class DatabaseScheduledJobLock implements IScheduledJobLock {
         });
       } catch (error) {
-        logger.error(
-          { jobName, err: error },
-          "scheduled_job_claim_release_failed",
-        );
+        logger.error({ jobName, err: error }, "scheduled_job_claim_release_failed");
         throw error;
       } finally {
@@ -106,7 +97,5 @@ export class InMemoryScheduledJobLock implements IScheduledJobLock {
   private readonly inFlight = new Set<string>();

-  async tryAcquire(
-    jobName: string,
-  ): Promise<(() => Promise<void>) | null> {
+  async tryAcquire(jobName: string): Promise<(() => Promise<void>) | null> {
     if (this.inFlight.has(jobName)) {
       return null;
```

### B.19 `src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts`

```diff
diff --git aa/src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts bb/src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts
index 3cbbec0..5dfbab9 100644
--- aa/src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts
+++ bb/src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts
@@ -1,5 +1,3 @@
-import {
-  evaluateShiprocketHyperlocalBookingEligibility,
-} from "../provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.js";
+import { evaluateShiprocketHyperlocalBookingEligibility } from "../provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.js";
 import { applyCancellationPolicyEligibility } from "./orchestration.cancellation-policy.js";
 import { EXCLUSION_REASONS } from "./orchestration.constants.js";
@@ -103,3 +101,3 @@ export function buildProviderEvaluationOutcome(
     scoreBreakdown: null,
   };
-}
\ No newline at end of file
+}
```

### B.20 `src/modules/orchestration/orchestration.constants.ts`

```diff
diff --git aa/src/modules/orchestration/orchestration.constants.ts bb/src/modules/orchestration/orchestration.constants.ts
index 604d532..56ff192 100644
--- aa/src/modules/orchestration/orchestration.constants.ts
+++ bb/src/modules/orchestration/orchestration.constants.ts
@@ -51,13 +51,6 @@ export const ORCHESTRATION_BLOCKED_STATUSES: DeliveryStatus[] = [
 ];

-export const ORCHESTRATION_RETRYABLE_STATUSES: DeliveryStatus[] = [
-  "CREATED",
-  "FAILED",
-];
+export const ORCHESTRATION_RETRYABLE_STATUSES: DeliveryStatus[] = ["CREATED", "FAILED"];

 /** Service types that support scheduled delivery windows. */
-export const SCHEDULED_SERVICE_TYPES = new Set([
-  "SCHEDULED",
-  "EXPRESS",
-  "SAME_DAY",
-]);
+export const SCHEDULED_SERVICE_TYPES = new Set(["SCHEDULED", "EXPRESS", "SAME_DAY"]);
```

### B.21 `src/modules/orchestration/orchestration.service.ts`

```diff
diff --git aa/src/modules/orchestration/orchestration.service.ts bb/src/modules/orchestration/orchestration.service.ts
index 6705691..bd57371 100644
--- aa/src/modules/orchestration/orchestration.service.ts
+++ bb/src/modules/orchestration/orchestration.service.ts
@@ -266,6 +266,7 @@ export class OrchestrationService {
     }

-    const priorCompleted =
-      await this.orchestrationRepo.findLatestCompletedByDeliveryId(input.deliveryId);
+    const priorCompleted = await this.orchestrationRepo.findLatestCompletedByDeliveryId(
+      input.deliveryId,
+    );
     if (
       priorCompleted?.selectedOption &&
```

### B.22 `src/modules/payment/gateways/refund-gateway-outcome.ts`

```diff
diff --git aa/src/modules/payment/gateways/refund-gateway-outcome.ts bb/src/modules/payment/gateways/refund-gateway-outcome.ts
index 61a816c..59f21e9 100644
--- aa/src/modules/payment/gateways/refund-gateway-outcome.ts
+++ bb/src/modules/payment/gateways/refund-gateway-outcome.ts
@@ -85,6 +85,5 @@ export function classifyRefundGatewayError(error: unknown): {
       ambiguous: false,
       message,
-      code:
-        error instanceof RefundGatewayRejectionError ? error.gatewayCode : null,
+      code: error instanceof RefundGatewayRejectionError ? error.gatewayCode : null,
     };
   }
```

### B.23 `src/modules/payment/payment.repository.ts`

```diff
diff --git aa/src/modules/payment/payment.repository.ts bb/src/modules/payment/payment.repository.ts
index 498055f..a150b52 100644
--- aa/src/modules/payment/payment.repository.ts
+++ bb/src/modules/payment/payment.repository.ts
@@ -688,8 +688,5 @@ export class PrismaPaymentRepository implements IPaymentRepository {
   }

-  async listPendingRefunds(input: {
-    limit: number;
-    now: Date;
-  }): Promise<RefundDto[]> {
+  async listPendingRefunds(input: { limit: number; now: Date }): Promise<RefundDto[]> {
     const rows = await this.db().refund.findMany({
       where: {
```

### B.24 `src/modules/payment/payment.service.ts`

```diff
diff --git aa/src/modules/payment/payment.service.ts bb/src/modules/payment/payment.service.ts
index ebbf2ab..7e6544e 100644
--- aa/src/modules/payment/payment.service.ts
+++ bb/src/modules/payment/payment.service.ts
@@ -260,8 +260,5 @@ export class PaymentService {
         throw error;
       }
-      if (
-        !ACTIVE_CREATE_STATUSES.has(raced.status) &&
-        raced.status !== "PAID"
-      ) {
+      if (!ACTIVE_CREATE_STATUSES.has(raced.status) && raced.status !== "PAID") {
         throw new AppError("Payment already exists for this delivery.", {
           statusCode: 409,
@@ -326,8 +323,11 @@ export class PaymentService {
   }) {
     if (env.NODE_ENV === "production") {
-      throw new AppError("Controlled first-live operator payment is not permitted in production.", {
-        statusCode: 403,
-        code: ErrorCodes.FORBIDDEN,
-      });
+      throw new AppError(
+        "Controlled first-live operator payment is not permitted in production.",
+        {
+          statusCode: 403,
+          code: ErrorCodes.FORBIDDEN,
+        },
+      );
     }

@@ -342,11 +342,10 @@ export class PaymentService {
     }

-    const operatorAuthorization = issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm(
-      {
+    const operatorAuthorization =
+      issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
         confirmFirstLiveBook: input.confirmFirstLiveBook,
         deliveryId: input.deliveryId,
         operation: "payment",
-      },
-    );
+      });
     if (!operatorAuthorization) {
       throw new AppError("First-live operator payment confirmation is required.", {
@@ -365,6 +364,7 @@ export class PaymentService {
     const delivery = toDeliveryDetailDto(deliveryRecord);

-    const orchestration =
-      await this.orchestrationRepo.findLatestCompletedByDeliveryId(input.deliveryId);
+    const orchestration = await this.orchestrationRepo.findLatestCompletedByDeliveryId(
+      input.deliveryId,
+    );
     const selectedOption = orchestration?.selectedOption;
     if (!selectedOption || !isControlledFirstLiveOrchestrationOption(selectedOption)) {
@@ -1028,8 +1028,5 @@ export class PaymentService {

     if (summary.examined > 0) {
-      logger.info(
-        { ...summary, limit },
-        "refund_reconciliation_sweep_completed",
-      );
+      logger.info({ ...summary, limit }, "refund_reconciliation_sweep_completed");
     }
     return summary;
@@ -1046,6 +1043,5 @@ export class PaymentService {
       baseDelayMs:
         options.retryBaseDelayMs ?? DEFAULT_REFUND_RECONCILIATION_RETRY_BASE_MS,
-      maxDelayMs:
-        options.retryMaxDelayMs ?? DEFAULT_REFUND_RECONCILIATION_RETRY_MAX_MS,
+      maxDelayMs: options.retryMaxDelayMs ?? DEFAULT_REFUND_RECONCILIATION_RETRY_MAX_MS,
     });
   }
@@ -1481,6 +1477,7 @@ export class PaymentService {
     operatorAuthorization?: ControlledFirstLiveOperatorAuthorization;
   }): Promise<void> {
-    const orchestration =
-      await this.orchestrationRepo.findLatestCompletedByDeliveryId(input.deliveryId);
+    const orchestration = await this.orchestrationRepo.findLatestCompletedByDeliveryId(
+      input.deliveryId,
+    );
     const selectedOption = orchestration?.selectedOption;
     if (!selectedOption || !isControlledFirstLiveOrchestrationOption(selectedOption)) {
@@ -1520,6 +1517,7 @@ export class PaymentService {
     }

-    const orchestration =
-      await this.orchestrationRepo.findLatestCompletedByDeliveryId(payment.deliveryId);
+    const orchestration = await this.orchestrationRepo.findLatestCompletedByDeliveryId(
+      payment.deliveryId,
+    );
     const selectedOption = orchestration?.selectedOption;
     if (selectedOption && isControlledFirstLiveOrchestrationOption(selectedOption)) {
```

### B.25 `src/modules/provider/adapters/provider-api-extract-ids.ts`

```diff
diff --git aa/src/modules/provider/adapters/provider-api-extract-ids.ts bb/src/modules/provider/adapters/provider-api-extract-ids.ts
index 489e2dd..060bd5d 100644
--- aa/src/modules/provider/adapters/provider-api-extract-ids.ts
+++ bb/src/modules/provider/adapters/provider-api-extract-ids.ts
@@ -41,3 +41,3 @@ export function extractIdsFromHttpBodies(input: {
     courierId: pickString(res.courier_id, data.courier_id, courierFromReq),
   };
-}
\ No newline at end of file
+}
```

### B.26 `src/modules/provider/adapters/provider-api-redaction.ts`

```diff
diff --git aa/src/modules/provider/adapters/provider-api-redaction.ts bb/src/modules/provider/adapters/provider-api-redaction.ts
index 6a66897..316f16f 100644
--- aa/src/modules/provider/adapters/provider-api-redaction.ts
+++ bb/src/modules/provider/adapters/provider-api-redaction.ts
@@ -154,6 +154,5 @@ export function redactProviderHttpHeaders(
   const redacted: Record<string, string> = {};
   for (const [key, value] of Object.entries(headers)) {
-    redacted[key] =
-      REDACTED_HEADER_NAMES.has(key.toLowerCase()) ? "[REDACTED]" : value;
+    redacted[key] = REDACTED_HEADER_NAMES.has(key.toLowerCase()) ? "[REDACTED]" : value;
   }
   return redacted;
@@ -166,3 +165,3 @@ export function truncateRawWebhookBody(rawBody: string, maxBytes = 8192): string
   }
   return buf.subarray(0, maxBytes).toString("utf8") + "…[truncated]";
-}
\ No newline at end of file
+}
```

### B.27 `src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts
index 92088d2..f0736ab 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts
@@ -58,5 +58,7 @@ export class ShiprocketAccountService {
   ) {}

-  async getWalletBalance(ctx: AdapterExecutionContext): Promise<ShiprocketWalletBalance> {
+  async getWalletBalance(
+    ctx: AdapterExecutionContext,
+  ): Promise<ShiprocketWalletBalance> {
     const response = await shiprocketAuthenticatedReadRequest({
       http: this.http,
```

### B.28 `src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts
index 00f9963..d67c296 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts
@@ -16,6 +16,5 @@ export const DEFAULT_SHIPROCKET_AWB_COURIER_POLICY: ShiprocketAwbCourierPolicy =

 export type ShiprocketAssignAwbMode =
-  | "QUOTE_COURIER_ID"
-  | "PROVIDER_DEFAULT_OMIT_COURIER_ID";
+  "QUOTE_COURIER_ID" | "PROVIDER_DEFAULT_OMIT_COURIER_ID";

 export function resolveShiprocketAwbCourierPolicyFromEnv(
@@ -141,3 +140,3 @@ export function buildShiprocketAssignAwbRequestBody(input: {

   return { shipment_id };
-}
\ No newline at end of file
+}
```

### B.29 `src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts
index f5bf5b7..04a6e00 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts
@@ -261,5 +261,6 @@ export function buildShiprocketAdhocOrderPayload(input: {
   const orderDate = `${now.toISOString().slice(0, 10)} ${now.toISOString().slice(11, 16)}`;
   const subTotal = resolveSubTotalInr(request);
-  const { billingPhone, shippingPhone } = resolveShiprocketBookingContactPhones(request);
+  const { billingPhone, shippingPhone } =
+    resolveShiprocketBookingContactPhones(request);

   return {
```

### B.30 `src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts
index a15f172..6918cca 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts
@@ -359,5 +359,6 @@ export class ShiprocketBookingService {
     channelOrderId: string;
   }): Promise<NormalizedBookingResult> {
-    const { request, ctx, token, created, courierId, assignMode, channelOrderId } = input;
+    const { request, ctx, token, created, courierId, assignMode, channelOrderId } =
+      input;

     let orderSnapshot = created;
@@ -525,5 +526,4 @@ export class ShiprocketBookingService {
     return { body: response.data };
   }
-
 }
```

### B.31 `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts
index 007311d..a70f88f 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts
@@ -40,5 +40,7 @@ export function issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookCo
   operation: ControlledFirstLiveOperatorOperation;
 }): ControlledFirstLiveOperatorAuthorization | undefined {
-  if (input.confirmFirstLiveBook?.trim() !== SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE) {
+  if (
+    input.confirmFirstLiveBook?.trim() !== SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE
+  ) {
     return undefined;
   }
@@ -62,8 +64,5 @@ export function isControlledFirstLiveOperatorAuthorization(
   }
   const auth = value as ControlledFirstLiveOperatorAuthorization;
-  return (
-    auth.deliveryId === context.deliveryId &&
-    auth.operation === context.operation
-  );
+  return auth.deliveryId === context.deliveryId && auth.operation === context.operation;
 }

@@ -141,8 +140,11 @@ function assertControlledFirstLiveOperatorSelectionAllowed(input: {

   if (env.NODE_ENV === "production") {
-    throw new AppError("Controlled first-live operator path is not permitted in production.", {
-      statusCode: 403,
-      code: ErrorCodes.FORBIDDEN,
-    });
+    throw new AppError(
+      "Controlled first-live operator path is not permitted in production.",
+      {
+        statusCode: 403,
+        code: ErrorCodes.FORBIDDEN,
+      },
+    );
   }
 }
@@ -168,5 +170,6 @@ export function assertControlledFirstLiveOperatorBookingAllowed(input: {
   }

-  const bookingEnabled = input.shiprocketBookingEnabled ?? env.SHIPROCKET_BOOKING_ENABLED;
+  const bookingEnabled =
+    input.shiprocketBookingEnabled ?? env.SHIPROCKET_BOOKING_ENABLED;
   if (!bookingEnabled) {
     throw new AppError("Shiprocket booking is not enabled.", {
@@ -188,3 +191,3 @@ export function assertControlledFirstLiveOperatorStubPaymentAllowed(input: {
     operation: "payment",
   });
-}
\ No newline at end of file
+}
```

### B.32 `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts
index 68844be..7436f90 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts
@@ -8,3 +8,3 @@ export const SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE =
 /** Metadata key on orchestration completion for audit. */
 export const SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_MARKER =
-  "shiprocketControlledFirstLiveOrchestration";
\ No newline at end of file
+  "shiprocketControlledFirstLiveOrchestration";
```

### B.33 `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts
index 8245ccb..ea3d4a8 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts
@@ -111,7 +111,9 @@ export function providerMetadataMatchesFirstLiveRoute(
 }

-export function assertShiprocketProviderForControlledFirstLive(providerCode: string): void {
+export function assertShiprocketProviderForControlledFirstLive(
+  providerCode: string,
+): void {
   if (providerCode !== SHIPROCKET_PROVIDER_CODE) {
     throw new Error("Controlled first-live orchestration is limited to SHIPROCKET.");
   }
-}
\ No newline at end of file
+}
```

### B.34 `src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts
index e593ed1..fa792e3 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts
@@ -17,3 +17,3 @@ export function isControlledFirstLiveOrchestrationOption(
   }
   return option.selectionReason === SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON;
-}
\ No newline at end of file
+}
```

### B.35 `src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts
index ee9c107..1be5773 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts
@@ -10,6 +10,5 @@ export const SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 = {
     latitude: 30.6961314,
     longitude: 76.7158492,
-    addressText:
-      "Mohali Sector 70, Sahibzada Ajit Singh Nagar, Punjab 160071, India",
+    addressText: "Mohali Sector 70, Sahibzada Ajit Singh Nagar, Punjab 160071, India",
     postalCode: "160071",
     city: "Sahibzada Ajit Singh Nagar",
@@ -34,3 +33,3 @@ export const SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 = {
     quantity: 1,
   },
-} as const;
\ No newline at end of file
+} as const;
```

### B.36 `src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts
index 8850ac5..03ba58d 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts
@@ -46,5 +46,9 @@ function resolvePositiveRateInr(input: {
 }): number | null {
   const quoteAmount = input.quote?.amount?.amount;
-  if (typeof quoteAmount === "number" && Number.isFinite(quoteAmount) && quoteAmount > 0) {
+  if (
+    typeof quoteAmount === "number" &&
+    Number.isFinite(quoteAmount) &&
+    quoteAmount > 0
+  ) {
     return quoteAmount;
   }
```

### B.37 `src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts
index 26a57fd..a60cbb9 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.ts
@@ -462,18 +462,17 @@ export async function runShiprocketLiveLifecycle(
   }

-    if (input.skipCancellation) {
-      assertShiprocketFirstLiveBookConfirmation({
-        confirmPhrase: input.confirmFirstLiveBook,
-      });
-    }
+  if (input.skipCancellation) {
+    assertShiprocketFirstLiveBookConfirmation({
+      confirmPhrase: input.confirmFirstLiveBook,
+    });
+  }

-    const controlledFirstLiveOperatorAuthorization =
-      input.skipCancellation
-        ? issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
-            confirmFirstLiveBook: input.confirmFirstLiveBook,
-            deliveryId: input.deliveryId,
-            operation: "booking",
-          })
-        : undefined;
+  const controlledFirstLiveOperatorAuthorization = input.skipCancellation
+    ? issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
+        confirmFirstLiveBook: input.confirmFirstLiveBook,
+        deliveryId: input.deliveryId,
+        operation: "booking",
+      })
+    : undefined;

   let runDirectory: string | null = null;
```

### B.38 `src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts
index e1c457c..8977cdc 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts
@@ -8,6 +8,5 @@ export const SHIPROCKET_SANDBOX_HOST = "api-sandbox.shiprocket.in";
 export const SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE = "I_UNDERSTAND_LIVE_PRODUCTION";
 export const SHIPROCKET_LIVE_CANCEL_CONFIRM_PHRASE = "I_UNDERSTAND_CANCEL_ONCE";
-export const SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE =
-  "I_UNDERSTAND_FIRST_LIVE_BOOK";
+export const SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE = "I_UNDERSTAND_FIRST_LIVE_BOOK";

 export class ShiprocketLiveLifecycleGuardError extends Error {
```

### B.39 `src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts
index 093750c..bf20321 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts
@@ -25,8 +25,5 @@ export function logShiprocketOperationalTrackingReadiness(): void {

   if (!env.SHIPROCKET_PICKUP_LOCATION?.trim()) {
-    logger.warn(
-      { configured: false },
-      "shiprocket_pickup_location_not_configured",
-    );
+    logger.warn({ configured: false }, "shiprocket_pickup_location_not_configured");
   }
-}
\ No newline at end of file
+}
```

### B.40 `src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts
index 94fbd36..b5546f9 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts
@@ -32,3 +32,3 @@ export function assertShiprocketPickupLocationForAdhocPayload(): string {
   }
   return pickupLocation;
-}
\ No newline at end of file
+}
```

### B.41 `src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts
index fd73824..5d8b53f 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts
@@ -94,3 +94,3 @@ export function reconcilePostAssignCourier(input: {
     message: null,
   };
-}
\ No newline at end of file
+}
```

### B.42 `src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts bb/src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts
index 8fae310..0654de5 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts
@@ -33,6 +33,5 @@ export type ShiprocketTrackingEligibilityInput = {

 export type ShiprocketTrackingEligibilityResult =
-  | { eligible: true; resolvedOrderId: string }
-  | { eligible: false; reason: string };
+  { eligible: true; resolvedOrderId: string } | { eligible: false; reason: string };

 export function evaluateShiprocketTrackingEligibility(
@@ -127,3 +126,3 @@ export function isShiprocketPreConfirmationObservation(input: {
     input.bookingStatus === "HOLD"
   );
-}
\ No newline at end of file
+}
```

### B.43 `src/modules/provider/adapters/shiprocket/shiprocket.constants.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket.constants.ts bb/src/modules/provider/adapters/shiprocket/shiprocket.constants.ts
index ff3ff4d..486e0e4 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket.constants.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket.constants.ts
@@ -81,3 +81,3 @@ export function shiprocketPhase1CancellationPolicy(): CancellationPolicy {
     source: "DUTT_CONFIG",
   };
-}
\ No newline at end of file
+}
```

### B.44 `src/modules/provider/adapters/shiprocket/shiprocket.types.ts`

```diff
diff --git aa/src/modules/provider/adapters/shiprocket/shiprocket.types.ts bb/src/modules/provider/adapters/shiprocket/shiprocket.types.ts
index 981e980..ceec318 100644
--- aa/src/modules/provider/adapters/shiprocket/shiprocket.types.ts
+++ bb/src/modules/provider/adapters/shiprocket/shiprocket.types.ts
@@ -126,5 +126,7 @@ export const shiprocketPickupLocationRowSchema = z
   .passthrough();

-export type ShiprocketPickupLocationRow = z.infer<typeof shiprocketPickupLocationRowSchema>;
+export type ShiprocketPickupLocationRow = z.infer<
+  typeof shiprocketPickupLocationRowSchema
+>;

 export const shiprocketPickupLocationsResponseSchema = z
```

### B.45 `src/modules/provider/provider-api-call.repository.ts`

```diff
diff --git aa/src/modules/provider/provider-api-call.repository.ts bb/src/modules/provider/provider-api-call.repository.ts
index 8bedbb4..44ab0d1 100644
--- aa/src/modules/provider/provider-api-call.repository.ts
+++ bb/src/modules/provider/provider-api-call.repository.ts
@@ -59,3 +59,3 @@ export class ProviderApiCallRepository implements IProviderApiCallRepository {
 }

-export const providerApiCallRepository = new ProviderApiCallRepository();
\ No newline at end of file
+export const providerApiCallRepository = new ProviderApiCallRepository();
```

### B.46 `src/modules/provider/provider-api-call.service.ts`

```diff
diff --git aa/src/modules/provider/provider-api-call.service.ts bb/src/modules/provider/provider-api-call.service.ts
index 969dd2c..c3dcff8 100644
--- aa/src/modules/provider/provider-api-call.service.ts
+++ bb/src/modules/provider/provider-api-call.service.ts
@@ -34,11 +34,12 @@ function mapOutcome(
 }

-function isSuccessOutcome(outcome: ShiprocketLiveLifecycleHttpExchangeOutcome): boolean {
+function isSuccessOutcome(
+  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome,
+): boolean {
   return outcome === "success";
 }

 export type PersistProviderApiCallResult =
-  | { persisted: true; id: string }
-  | { persisted: false; error: string };
+  { persisted: true; id: string } | { persisted: false; error: string };

 export class ProviderApiCallService {
@@ -47,5 +48,7 @@ export class ProviderApiCallService {
   ) {}

-  async persist(input: PersistProviderApiCallInput): Promise<PersistProviderApiCallResult> {
+  async persist(
+    input: PersistProviderApiCallInput,
+  ): Promise<PersistProviderApiCallResult> {
     if (input.providerCode !== "SHIPROCKET") {
       return { persisted: true, id: "skipped-non-shiprocket" };
@@ -58,6 +61,5 @@ export class ProviderApiCallService {
     });

-    const deliveryId =
-      input.deliveryId ?? auditContext?.deliveryId ?? null;
+    const deliveryId = input.deliveryId ?? auditContext?.deliveryId ?? null;
     const providerOrderId =
       input.providerOrderId ??
@@ -105,3 +107,3 @@ export class ProviderApiCallService {
 }

-export const providerApiCallService = new ProviderApiCallService();
\ No newline at end of file
+export const providerApiCallService = new ProviderApiCallService();
```

### B.47 `src/modules/provider/provider-http-audit-context.ts`

```diff
diff --git aa/src/modules/provider/provider-http-audit-context.ts bb/src/modules/provider/provider-http-audit-context.ts
index 9b4e138..f27f41c 100644
--- aa/src/modules/provider/provider-http-audit-context.ts
+++ bb/src/modules/provider/provider-http-audit-context.ts
@@ -29,3 +29,3 @@ export function extractDeliveryIdFromAdapterPayload(
     ? deliveryId
     : undefined;
-}
\ No newline at end of file
+}
```

### B.48 `src/modules/provider/provider.delivery-link.prisma.ts`

```diff
diff --git aa/src/modules/provider/provider.delivery-link.prisma.ts bb/src/modules/provider/provider.delivery-link.prisma.ts
index 0ac10e5..c9623c3 100644
--- aa/src/modules/provider/provider.delivery-link.prisma.ts
+++ bb/src/modules/provider/provider.delivery-link.prisma.ts
@@ -21,9 +21,5 @@ type BookingMatch = {
 };

-const SHIPROCKET_WEBHOOK_BOOKING_STATUSES = [
-  "BOOKED",
-  "PENDING_COST",
-  "HOLD",
-] as const;
+const SHIPROCKET_WEBHOOK_BOOKING_STATUSES = ["BOOKED", "PENDING_COST", "HOLD"] as const;

 type ShiprocketWebhookBookingRow = {
```

### B.49 `src/modules/provider/provider.webhook.repository.ts`

```diff
diff --git aa/src/modules/provider/provider.webhook.repository.ts bb/src/modules/provider/provider.webhook.repository.ts
index cc11013..b29617d 100644
--- aa/src/modules/provider/provider.webhook.repository.ts
+++ bb/src/modules/provider/provider.webhook.repository.ts
@@ -82,6 +82,5 @@ export class ProviderWebhookEventRepository implements IProviderWebhookEventRepo
           processingStatus: initialStatus,
           processingError: input.processingError ?? null,
-          processedAt:
-            initialStatus === "RECEIVED" ? null : new Date(),
+          processedAt: initialStatus === "RECEIVED" ? null : new Date(),
           processingAttempts: initialStatus === "RECEIVED" ? 0 : 1,
         },
```

### B.50 `src/modules/provider/webhook/shiprocket-provider-webhook.service.ts`

```diff
diff --git aa/src/modules/provider/webhook/shiprocket-provider-webhook.service.ts bb/src/modules/provider/webhook/shiprocket-provider-webhook.service.ts
index 48ecd60..072938d 100644
--- aa/src/modules/provider/webhook/shiprocket-provider-webhook.service.ts
+++ bb/src/modules/provider/webhook/shiprocket-provider-webhook.service.ts
@@ -426,9 +426,9 @@ export class ShiprocketProviderWebhookService {
             eta: null,
             trackingUrl: null,
-          metadata: {
-            ...scan.metadata,
-            skipForwardDeliveryLifecycle: scan.skipForwardDeliveryLifecycle,
-            providerWebhookEventId: eventRecord.id,
-          },
+            metadata: {
+              ...scan.metadata,
+              skipForwardDeliveryLifecycle: scan.skipForwardDeliveryLifecycle,
+              providerWebhookEventId: eventRecord.id,
+            },
           },
           metadata: scan.metadata,
```

### B.51 `src/modules/tracking/tracking-publication.service.ts`

```diff
diff --git aa/src/modules/tracking/tracking-publication.service.ts bb/src/modules/tracking/tracking-publication.service.ts
index 58e9a93..b46d8e3 100644
--- aa/src/modules/tracking/tracking-publication.service.ts
+++ bb/src/modules/tracking/tracking-publication.service.ts
@@ -26,5 +26,6 @@ export class TrackingPublicationService {
     } else {
       status = "FAILED";
-      errorMessage = "TRACKING_WEBSOCKET_PUBLISH_ENABLED is set but no publisher is implemented.";
+      errorMessage =
+        "TRACKING_WEBSOCKET_PUBLISH_ENABLED is set but no publisher is implemented.";
     }

@@ -62,3 +63,3 @@ export class TrackingPublicationService {
 }

-export const trackingPublicationService = new TrackingPublicationService();
\ No newline at end of file
+export const trackingPublicationService = new TrackingPublicationService();
```

### B.52 `src/modules/tracking/tracking.service.ts`

```diff
diff --git aa/src/modules/tracking/tracking.service.ts bb/src/modules/tracking/tracking.service.ts
index f3e77d6..022d187 100644
--- aa/src/modules/tracking/tracking.service.ts
+++ bb/src/modules/tracking/tracking.service.ts
@@ -315,7 +315,6 @@ export class TrackingService {

     if (input.source === "PROVIDER_WEBHOOK" && point) {
-      const { trackingPublicationService } = await import(
-        "./tracking-publication.service.js"
-      );
+      const { trackingPublicationService } =
+        await import("./tracking-publication.service.js");
       const webhookEventId =
         typeof input.tracking.metadata?.providerWebhookEventId === "string"
@@ -352,7 +351,6 @@ export class TrackingService {

     const booking = await this.bookingRepo.findById(input.providerBookingId);
-    const cancellationProcessing = await this.cancellationRepo.findProcessingByDeliveryId(
-      input.deliveryId,
-    );
+    const cancellationProcessing =
+      await this.cancellationRepo.findProcessingByDeliveryId(input.deliveryId);

     const preConfirmationObservation = booking
```

### B.53 `src/modules/waitlist/waitlist.campaign.service.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.campaign.service.ts bb/src/modules/waitlist/waitlist.campaign.service.ts
index 04cdcb1..0aed8fa 100644
--- aa/src/modules/waitlist/waitlist.campaign.service.ts
+++ bb/src/modules/waitlist/waitlist.campaign.service.ts
@@ -346,5 +346,8 @@ export class WaitlistCampaignService {
         status: refreshed?.status ?? result.campaign.status,
         recipientCount: result.recipientCount,
-        startedAt: refreshed?.startedAt?.toISOString() ?? result.campaign.startedAt?.toISOString() ?? null,
+        startedAt:
+          refreshed?.startedAt?.toISOString() ??
+          result.campaign.startedAt?.toISOString() ??
+          null,
         alreadyStarted: result.outcome === "ALREADY_STARTED",
       },
```

### B.54 `src/modules/waitlist/waitlist.copy.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.copy.ts bb/src/modules/waitlist/waitlist.copy.ts
index 2867581..806ed35 100644
--- aa/src/modules/waitlist/waitlist.copy.ts
+++ bb/src/modules/waitlist/waitlist.copy.ts
@@ -72,9 +72,5 @@ export function resolveWaitlistPromotionPeriodIst(
     const start = new Date(startsAt).getTime();
     const end = new Date(endsAt).getTime();
-    if (
-      Number.isFinite(start) &&
-      Number.isFinite(end) &&
-      end > start
-    ) {
+    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
       const effectiveStart = Math.max(start, globalStart);
       const effectiveEnd = Math.min(end, globalEnd);
@@ -87,8 +83,5 @@ export function resolveWaitlistPromotionPeriodIst(
     }
   }
-  return formatWaitlistPromotionPeriodIst(
-    new Date(globalStart),
-    new Date(globalEnd),
-  );
+  return formatWaitlistPromotionPeriodIst(new Date(globalStart), new Date(globalEnd));
 }

@@ -97,7 +90,5 @@ export const WAITLIST_POLICY_COPY = {
   launchDateTimeIst: formatIstDateTime(WAITLIST_LAUNCH_AT_ISO),
   promotionPeriodIst: resolveWaitlistPromotionPeriodIst(),
-  registrationCutoffDateTimeIst: formatIstDateTime(
-    WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
-  ),
+  registrationCutoffDateTimeIst: formatIstDateTime(WAITLIST_REGISTRATION_CUTOFF_AT_ISO),
   promotionFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
   regularFeeDefaultPercent: DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
```

### B.55 `src/modules/waitlist/waitlist.readiness.repository.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.readiness.repository.ts bb/src/modules/waitlist/waitlist.readiness.repository.ts
index 218b1b3..abff349 100644
--- aa/src/modules/waitlist/waitlist.readiness.repository.ts
+++ bb/src/modules/waitlist/waitlist.readiness.repository.ts
@@ -138,7 +138,5 @@ export class PrismaWaitlistReadinessRepository implements IWaitlistReadinessRepo

     const [authSchemaReady, waitlistSchema] = await Promise.all([
-      findMissingAuthSchemaTables(
-        prisma as unknown as AuthSchemaQueryClient,
-      )
+      findMissingAuthSchemaTables(prisma as unknown as AuthSchemaQueryClient)
         .then((missingAuthTables) => missingAuthTables.length === 0)
         .catch(() => false),
```

### B.56 `src/modules/waitlist/waitlist.registration.repository.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.registration.repository.ts bb/src/modules/waitlist/waitlist.registration.repository.ts
index be19bd3..31e513b 100644
--- aa/src/modules/waitlist/waitlist.registration.repository.ts
+++ bb/src/modules/waitlist/waitlist.registration.repository.ts
@@ -532,5 +532,4 @@ export class PrismaWaitlistRegistrationRepository implements IWaitlistRegistrati
     });
   }
-
 }
```

### B.57 `src/modules/waitlist/waitlist.schema-readiness.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.schema-readiness.ts bb/src/modules/waitlist/waitlist.schema-readiness.ts
index 51f2299..51cf6ca 100644
--- aa/src/modules/waitlist/waitlist.schema-readiness.ts
+++ bb/src/modules/waitlist/waitlist.schema-readiness.ts
@@ -1,6 +1,5 @@
 export const WAITLIST_PHASE20B_SCHEMA_BLOCKERS = {
   autoRolloutColumnMissing: "waitlist_schema_missing_auto_rollout_column",
-  autoRolloutColumnIncompatible:
-    "waitlist_schema_incompatible_auto_rollout_column",
+  autoRolloutColumnIncompatible: "waitlist_schema_incompatible_auto_rollout_column",
   canonicalEmailUniqueIndexMissing:
     "waitlist_schema_missing_canonical_email_unique_index",
@@ -8,6 +7,5 @@ export const WAITLIST_PHASE20B_SCHEMA_BLOCKERS = {
     "waitlist_schema_incompatible_canonical_email_unique_index",
   autoRolloutIndexMissing: "waitlist_schema_missing_auto_rollout_index",
-  autoRolloutIndexIncompatible:
-    "waitlist_schema_incompatible_auto_rollout_index",
+  autoRolloutIndexIncompatible: "waitlist_schema_incompatible_auto_rollout_index",
   canonicalEmailFormatConstraintMissing:
     "waitlist_schema_missing_canonical_email_format_constraint",
@@ -223,7 +221,5 @@ function evaluatePhase20BSchema(
     normalizedColumnDefault(asString(row.column_default)) !== "false"
   ) {
-    blockers.push(
-      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible,
-    );
+    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible);
   }

@@ -244,16 +240,10 @@ function evaluatePhase20BSchema(
     asBoolean(row.auto_rollout_index_key_options_default) !== true
   ) {
-    blockers.push(
-      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible,
-    );
+    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible);
   }

-  const canonicalEmailIndexMethod = asString(
-    row.canonical_email_index_method,
-  );
+  const canonicalEmailIndexMethod = asString(row.canonical_email_index_method);
   if (canonicalEmailIndexMethod === null) {
-    blockers.push(
-      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexMissing,
-    );
+    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexMissing);
   } else {
     const keyExpression = asString(row.canonical_email_index_key_expression);
@@ -269,6 +259,5 @@ function evaluatePhase20BSchema(
       asBoolean(row.canonical_email_index_key_options_default) !== true ||
       keyExpression === null ||
-      normalizeSql(keyExpression) !==
-        EXPECTED_CANONICAL_EMAIL_INDEX_EXPRESSION
+      normalizeSql(keyExpression) !== EXPECTED_CANONICAL_EMAIL_INDEX_EXPRESSION
     ) {
       blockers.push(
@@ -278,7 +267,5 @@ function evaluatePhase20BSchema(
   }

-  const constraintType = asString(
-    row.canonical_email_format_constraint_type,
-  );
+  const constraintType = asString(row.canonical_email_format_constraint_type);
   if (constraintType === null) {
     blockers.push(
@@ -286,15 +273,10 @@ function evaluatePhase20BSchema(
     );
   } else {
-    const definition = asString(
-      row.canonical_email_format_constraint_definition,
-    );
+    const definition = asString(row.canonical_email_format_constraint_definition);
     if (
       constraintType.trim() !== "c" ||
-      asBoolean(
-        row.canonical_email_format_constraint_validated,
-      ) !== true ||
+      asBoolean(row.canonical_email_format_constraint_validated) !== true ||
       definition === null ||
-      normalizeSql(definition) !==
-        EXPECTED_CANONICAL_EMAIL_FORMAT_CONSTRAINT_DEFINITION
+      normalizeSql(definition) !== EXPECTED_CANONICAL_EMAIL_FORMAT_CONSTRAINT_DEFINITION
     ) {
       blockers.push(
@@ -310,7 +292,6 @@ export async function inspectWaitlistPhase20BSchema(
   client: WaitlistSchemaQueryClient,
 ): Promise<WaitlistSchemaReadiness> {
-  const rows = await client.$queryRawUnsafe<WaitlistSchemaCatalogRow[]>(
-    PHASE20B_SCHEMA_QUERY,
-  );
+  const rows =
+    await client.$queryRawUnsafe<WaitlistSchemaCatalogRow[]>(PHASE20B_SCHEMA_QUERY);
   const row = Array.isArray(rows) ? rows[0] : undefined;
   if (!row || typeof row !== "object") {
```

### B.58 `src/modules/waitlist/waitlist.service.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.service.ts bb/src/modules/waitlist/waitlist.service.ts
index af008fb..f0d847b 100644
--- aa/src/modules/waitlist/waitlist.service.ts
+++ bb/src/modules/waitlist/waitlist.service.ts
@@ -87,5 +87,8 @@ export class WaitlistService {
     const registeredAt = this.now();

-    let operationalSettings = { registrationEnabled: true, confirmationEmailsEnabled: true };
+    let operationalSettings = {
+      registrationEnabled: true,
+      confirmationEmailsEnabled: true,
+    };
     try {
       operationalSettings = await this.settingsProvider.getSettings();
```

### B.59 `src/modules/waitlist/waitlist.settings.service.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.settings.service.ts bb/src/modules/waitlist/waitlist.settings.service.ts
index 76f9b30..2f839fd 100644
--- aa/src/modules/waitlist/waitlist.settings.service.ts
+++ bb/src/modules/waitlist/waitlist.settings.service.ts
@@ -3,16 +3,19 @@ import { logger } from "../../config/logger.js";
 import { AppError } from "../../core/errors/app-error.js";
 import { ErrorCodes } from "../../core/errors/error-codes.js";
-import {
-  PLATFORM_RUNTIME_SETTING_AUDIT_RESOURCE_ID,
-} from "../runtime-settings/runtime-settings.constants.js";
+import { PLATFORM_RUNTIME_SETTING_AUDIT_RESOURCE_ID } from "../runtime-settings/runtime-settings.constants.js";
 import {
   runtimeSettingsRepository,
   type IRuntimeSettingsRepository,
 } from "../runtime-settings/runtime-settings.repository.js";
-import { isPlatformRuntimeSettingsStoreUnavailable, isPrismaRuntimeConnectivityError } from "../runtime-settings/runtime-settings.storage-errors.js";
+import {
+  isPlatformRuntimeSettingsStoreUnavailable,
+  isPrismaRuntimeConnectivityError,
+} from "../runtime-settings/runtime-settings.storage-errors.js";
 import { z } from "zod";

-export const WAITLIST_REGISTRATION_ENABLED_KEY = "WAITLIST_REGISTRATION_ENABLED" as const satisfies PlatformRuntimeSettingKey;
-export const WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY = "WAITLIST_CONFIRMATION_EMAIL_ENABLED" as const satisfies PlatformRuntimeSettingKey;
+export const WAITLIST_REGISTRATION_ENABLED_KEY =
+  "WAITLIST_REGISTRATION_ENABLED" as const satisfies PlatformRuntimeSettingKey;
+export const WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY =
+  "WAITLIST_CONFIRMATION_EMAIL_ENABLED" as const satisfies PlatformRuntimeSettingKey;
 export const WAITLIST_OPERATIONAL_SETTING_KEYS = [
   WAITLIST_REGISTRATION_ENABLED_KEY,
@@ -84,11 +87,25 @@ function parseBooleanSetting(
   if (!row) return defaultTrueState();
   if (row.intValue === 1) {
-    return { value: true, source: "database", version: row.version, restartRequired: false };
+    return {
+      value: true,
+      source: "database",
+      version: row.version,
+      restartRequired: false,
+    };
   }
   if (row.intValue === 0) {
-    return { value: false, source: "database", version: row.version, restartRequired: false };
+    return {
+      value: false,
+      source: "database",
+      version: row.version,
+      restartRequired: false,
+    };
   }
   logger.warn(
-    { key: "waitlist_operational_setting", storedValue: row.intValue, version: row.version },
+    {
+      key: "waitlist_operational_setting",
+      storedValue: row.intValue,
+      version: row.version,
+    },
     "invalid_platform_runtime_setting_ignored",
   );
@@ -107,5 +124,7 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
   async getSettingStates(): Promise<WaitlistOperationalSettingStates> {
     try {
-      const rows = await this.repository.findByKeys([...WAITLIST_OPERATIONAL_SETTING_KEYS]);
+      const rows = await this.repository.findByKeys([
+        ...WAITLIST_OPERATIONAL_SETTING_KEYS,
+      ]);
       const byKey = new Map(rows.map((row) => [row.key, row]));
       return {
@@ -118,9 +137,15 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
       };
     } catch (error) {
-      if (isPlatformRuntimeSettingsStoreUnavailable(error) || isPrismaRuntimeConnectivityError(error)) {
+      if (
+        isPlatformRuntimeSettingsStoreUnavailable(error) ||
+        isPrismaRuntimeConnectivityError(error)
+      ) {
         logger.warn({ err: error }, "waitlist_operational_settings_read_unavailable");
         return {
           registrationEnabled: { ...defaultTrueState(), storageUnavailable: true },
-          confirmationEmailsEnabled: { ...defaultTrueState(), storageUnavailable: true },
+          confirmationEmailsEnabled: {
+            ...defaultTrueState(),
+            storageUnavailable: true,
+          },
         };
       }
@@ -194,12 +219,20 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
         );
       }
-      if (item.expectedVersion !== undefined && item.expectedVersion !== item.current.version) {
-        throw new AppError("Waitlist operational settings were updated elsewhere. Refresh and retry.", {
-          statusCode: 409,
-          code: ErrorCodes.CONFLICT,
-        });
+      if (
+        item.expectedVersion !== undefined &&
+        item.expectedVersion !== item.current.version
+      ) {
+        throw new AppError(
+          "Waitlist operational settings were updated elsewhere. Refresh and retry.",
+          {
+            statusCode: 409,
+            code: ErrorCodes.CONFLICT,
+          },
+        );
       }
     }
-    const actualChanges = planned.filter((item) => item.newValue !== item.current.value);
+    const actualChanges = planned.filter(
+      (item) => item.newValue !== item.current.value,
+    );
     if (actualChanges.length === 0) {
       return { states: current, audit: { outcome: "no_change", changes: [] } };
@@ -212,8 +245,11 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
             const existing = await this.repository.findByKey(item.key, tx);
             if (existing) {
-              throw new AppError("Waitlist operational settings were updated elsewhere. Refresh and retry.", {
-                statusCode: 409,
-                code: ErrorCodes.CONFLICT,
-              });
+              throw new AppError(
+                "Waitlist operational settings were updated elsewhere. Refresh and retry.",
+                {
+                  statusCode: 409,
+                  code: ErrorCodes.CONFLICT,
+                },
+              );
             }
             const created = await this.repository.createSetting(
@@ -239,8 +275,11 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
             );
             if (!updated) {
-              throw new AppError("Waitlist operational settings were updated elsewhere. Refresh and retry.", {
-                statusCode: 409,
-                code: ErrorCodes.CONFLICT,
-              });
+              throw new AppError(
+                "Waitlist operational settings were updated elsewhere. Refresh and retry.",
+                {
+                  statusCode: 409,
+                  code: ErrorCodes.CONFLICT,
+                },
+              );
             }
             changes.push({
@@ -267,9 +306,15 @@ export class WaitlistSettingsService implements WaitlistOperationalSettingsProvi
     } catch (error) {
       if (error instanceof AppError) throw error;
-      if (isPlatformRuntimeSettingsStoreUnavailable(error) || isPrismaRuntimeConnectivityError(error)) {
-        throw new AppError("Waitlist operational settings storage is not available. Apply database migrations or retry later.", {
-          statusCode: 503,
-          code: ErrorCodes.INTERNAL_ERROR,
-        });
+      if (
+        isPlatformRuntimeSettingsStoreUnavailable(error) ||
+        isPrismaRuntimeConnectivityError(error)
+      ) {
+        throw new AppError(
+          "Waitlist operational settings storage is not available. Apply database migrations or retry later.",
+          {
+            statusCode: 503,
+            code: ErrorCodes.INTERNAL_ERROR,
+          },
+        );
       }
       throw error;
```

### B.60 `src/modules/waitlist/waitlist.webhook.service.ts`

```diff
diff --git aa/src/modules/waitlist/waitlist.webhook.service.ts bb/src/modules/waitlist/waitlist.webhook.service.ts
index 67b620b..fae05c5 100644
--- aa/src/modules/waitlist/waitlist.webhook.service.ts
+++ bb/src/modules/waitlist/waitlist.webhook.service.ts
@@ -40,8 +40,5 @@ export function verifyWaitlistResendWebhookSignature(input: {
   } catch (error) {
     if (error instanceof SyntaxError) {
-      throw new WaitlistWebhookError(
-        "Malformed webhook payload.",
-        "MALFORMED_PAYLOAD",
-      );
+      throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
     }
     throw new WaitlistWebhookError("Invalid webhook signature.", "INVALID_SIGNATURE");
```

### B.61 `tests/cashfree-payment.gateway.test.ts`

```diff
diff --git aa/tests/cashfree-payment.gateway.test.ts bb/tests/cashfree-payment.gateway.test.ts
index 181f374..3a16254 100644
--- aa/tests/cashfree-payment.gateway.test.ts
+++ bb/tests/cashfree-payment.gateway.test.ts
@@ -195,9 +195,10 @@ describe("CashfreePaymentGateway", () => {

   it("classifies refund 4xx rejection as a definitive failure", async () => {
-    const fetchMock = vi.fn(async () =>
-      new Response(
-        JSON.stringify({ code: "refund_not_allowed", message: "Refund not allowed" }),
-        { status: 400 },
-      ),
+    const fetchMock = vi.fn(
+      async () =>
+        new Response(
+          JSON.stringify({ code: "refund_not_allowed", message: "Refund not allowed" }),
+          { status: 400 },
+        ),
     );
     vi.stubGlobal("fetch", fetchMock);
@@ -220,8 +221,5 @@ describe("CashfreePaymentGateway", () => {
     ["409 duplicate refund id", () => new Response("{}", { status: 409 })],
     ["429 rate limit", () => new Response("{}", { status: 429 })],
-    [
-      "invalid JSON on 200",
-      () => new Response("not-json", { status: 200 }),
-    ],
+    ["invalid JSON on 200", () => new Response("not-json", { status: 200 })],
     [
       "network failure",
```

### B.62 `tests/delivery.transitions.test.ts`

```diff
diff --git aa/tests/delivery.transitions.test.ts bb/tests/delivery.transitions.test.ts
index b2f2d06..534045c 100644
--- aa/tests/delivery.transitions.test.ts
+++ bb/tests/delivery.transitions.test.ts
@@ -10,15 +10,9 @@ describe("delivery transitions", () => {
   it("allows the operational lifecycle path", () => {
     expect(canTransitionDelivery("BOOKED", "DRIVER_ASSIGNED")).toBe(true);
-    expect(canTransitionDelivery("DRIVER_ASSIGNED", "PICKUP_OTP_PENDING")).toBe(
-      true,
-    );
+    expect(canTransitionDelivery("DRIVER_ASSIGNED", "PICKUP_OTP_PENDING")).toBe(true);
     expect(canTransitionDelivery("PICKUP_OTP_PENDING", "PICKED_UP")).toBe(true);
     expect(canTransitionDelivery("PICKED_UP", "IN_TRANSIT")).toBe(true);
-    expect(canTransitionDelivery("IN_TRANSIT", "DELIVERY_OTP_PENDING")).toBe(
-      true,
-    );
-    expect(canTransitionDelivery("DELIVERY_OTP_PENDING", "DELIVERED")).toBe(
-      true,
-    );
+    expect(canTransitionDelivery("IN_TRANSIT", "DELIVERY_OTP_PENDING")).toBe(true);
+    expect(canTransitionDelivery("DELIVERY_OTP_PENDING", "DELIVERED")).toBe(true);
   });

@@ -31,7 +25,5 @@ describe("delivery transitions", () => {

   it("detects stale operational transitions", () => {
-    expect(
-      isStaleOperationalTransition("IN_TRANSIT", "DRIVER_ASSIGNED"),
-    ).toBe(true);
+    expect(isStaleOperationalTransition("IN_TRANSIT", "DRIVER_ASSIGNED")).toBe(true);
     expect(isStaleOperationalTransition("DELIVERED", "IN_TRANSIT")).toBe(true);
     expect(isStaleOperationalTransition("PICKED_UP", "IN_TRANSIT")).toBe(false);
```

### B.63 `tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json`

```diff
diff --git aa/tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json bb/tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json
index 2c89700..2ce7c9e 100644
--- aa/tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json
+++ bb/tests/fixtures/shiprocket/hyperlocal-serviceability-live-quick-route-a.json
@@ -11,3 +11,3 @@
     }
   ]
-}
\ No newline at end of file
+}
```

### B.64 `tests/helpers/in-memory-payment-repository.ts`

```diff
diff --git aa/tests/helpers/in-memory-payment-repository.ts bb/tests/helpers/in-memory-payment-repository.ts
index af09989..528201f 100644
--- aa/tests/helpers/in-memory-payment-repository.ts
+++ bb/tests/helpers/in-memory-payment-repository.ts
@@ -431,8 +431,5 @@ export class InMemoryPaymentRepository implements IPaymentRepository {
   }

-  async listPendingRefunds(input: {
-    limit: number;
-    now: Date;
-  }): Promise<RefundDto[]> {
+  async listPendingRefunds(input: { limit: number; now: Date }): Promise<RefundDto[]> {
     return [...this.refunds.values()]
       .filter(
```

### B.65 `tests/helpers/in-memory-provider-webhook-event-repository.ts`

```diff
diff --git aa/tests/helpers/in-memory-provider-webhook-event-repository.ts bb/tests/helpers/in-memory-provider-webhook-event-repository.ts
index 7eda119..8ddc050 100644
--- aa/tests/helpers/in-memory-provider-webhook-event-repository.ts
+++ bb/tests/helpers/in-memory-provider-webhook-event-repository.ts
@@ -35,7 +35,10 @@ export class InMemoryProviderWebhookEventRepository implements IProviderWebhookE
       signatureVerified: input.signatureVerified,
       processingStatus: input.processingStatus ?? "RECEIVED",
-      processingAttempts: input.processingStatus && input.processingStatus !== "RECEIVED" ? 1 : 0,
+      processingAttempts:
+        input.processingStatus && input.processingStatus !== "RECEIVED" ? 1 : 0,
       processedAt:
-        input.processingStatus && input.processingStatus !== "RECEIVED" ? new Date() : null,
+        input.processingStatus && input.processingStatus !== "RECEIVED"
+          ? new Date()
+          : null,
       processingError: input.processingError ?? null,
       payloadHash: input.payloadHash,
```

### B.66 `tests/helpers/in-memory-waitlist-campaign-repository.ts`

```diff
diff --git aa/tests/helpers/in-memory-waitlist-campaign-repository.ts bb/tests/helpers/in-memory-waitlist-campaign-repository.ts
index e7b479d..3f28b50 100644
--- aa/tests/helpers/in-memory-waitlist-campaign-repository.ts
+++ bb/tests/helpers/in-memory-waitlist-campaign-repository.ts
@@ -327,8 +327,6 @@ export class InMemoryWaitlistCampaignRepository implements IWaitlistCampaignRepo
         (item) => item.id === recipient.waitlistRegistrationId,
       );
-      const promotionStartsAt =
-        registration?.promotionStartsAt ?? new Date(input.now);
-      const promotionEndsAt =
-        registration?.promotionEndsAt ?? new Date(input.now);
+      const promotionStartsAt = registration?.promotionStartsAt ?? new Date(input.now);
+      const promotionEndsAt = registration?.promotionEndsAt ?? new Date(input.now);
       claims.push({
         id: recipient.id,
```

### B.67 `tests/helpers/test-shiprocket-delivery-link-resolver.ts`

```diff
diff --git aa/tests/helpers/test-shiprocket-delivery-link-resolver.ts bb/tests/helpers/test-shiprocket-delivery-link-resolver.ts
index 3a4f5f2..e216e11 100644
--- aa/tests/helpers/test-shiprocket-delivery-link-resolver.ts
+++ bb/tests/helpers/test-shiprocket-delivery-link-resolver.ts
@@ -88,3 +88,3 @@ export class TestShiprocketDeliveryLinkResolver implements ProviderDeliveryLinkR
     };
   }
-}
\ No newline at end of file
+}
```

### B.68 `tests/resend.client.test.ts`

```diff
diff --git aa/tests/resend.client.test.ts bb/tests/resend.client.test.ts
index 34e23de..8eb73ec 100644
--- aa/tests/resend.client.test.ts
+++ bb/tests/resend.client.test.ts
@@ -80,7 +80,5 @@ describe("sendWithResend provider client", () => {
     );

-    await expect(sendWithResend(baseInput)).resolves.toBe(
-      "email_provider_trimmed",
-    );
+    await expect(sendWithResend(baseInput)).resolves.toBe("email_provider_trimmed");
   });

@@ -102,7 +100,5 @@ describe("sendWithResend provider client", () => {
       fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

-      const error = await sendWithResend(baseInput).catch(
-        (caught: unknown) => caught,
-      );
+      const error = await sendWithResend(baseInput).catch((caught: unknown) => caught);
       expect(error).toBeInstanceOf(EmailDeliveryError);
       expect(error).toMatchObject({
```

### B.69 `tests/shiprocket-booking.test.ts`

```diff
diff --git aa/tests/shiprocket-booking.test.ts bb/tests/shiprocket-booking.test.ts
index ae9a428..49a8db5 100644
--- aa/tests/shiprocket-booking.test.ts
+++ bb/tests/shiprocket-booking.test.ts
@@ -498,30 +498,34 @@ describe("Shiprocket booking lifecycle", () => {

     const http = {
-      request: vi.fn(async (_input: { request: { path: string; method: string; body?: unknown } }) => {
-        if (
-          _input.request.method === "GET" &&
-          _input.request.path.includes("orders/show")
-        ) {
-          showCalls += 1;
-          if (showCalls === 1) {
-            return { status: 404, data: {}, headers: {}, durationMs: 1 };
+      request: vi.fn(
+        async (_input: {
+          request: { path: string; method: string; body?: unknown };
+        }) => {
+          if (
+            _input.request.method === "GET" &&
+            _input.request.path.includes("orders/show")
+          ) {
+            showCalls += 1;
+            if (showCalls === 1) {
+              return { status: 404, data: {}, headers: {}, durationMs: 1 };
+            }
+            return { status: 200, data: showFixture, headers: {}, durationMs: 1 };
           }
-          return { status: 200, data: showFixture, headers: {}, durationMs: 1 };
-        }
-        if (
-          _input.request.method === "POST" &&
-          _input.request.path.includes("create/adhoc")
-        ) {
-          return { status: 200, data: createFixture, headers: {}, durationMs: 1 };
-        }
-        if (
-          _input.request.method === "POST" &&
-          _input.request.path.includes("assign/awb")
-        ) {
-          assignBody = _input.request.body as Record<string, unknown>;
-          return { status: 200, data: assignFixture, headers: {}, durationMs: 1 };
-        }
-        return { status: 404, data: {}, headers: {}, durationMs: 1 };
-      }),
+          if (
+            _input.request.method === "POST" &&
+            _input.request.path.includes("create/adhoc")
+          ) {
+            return { status: 200, data: createFixture, headers: {}, durationMs: 1 };
+          }
+          if (
+            _input.request.method === "POST" &&
+            _input.request.path.includes("assign/awb")
+          ) {
+            assignBody = _input.request.body as Record<string, unknown>;
+            return { status: 200, data: assignFixture, headers: {}, durationMs: 1 };
+          }
+          return { status: 404, data: {}, headers: {}, durationMs: 1 };
+        },
+      ),
     } as unknown as ProviderHttpClient;
```

### B.70 `tests/waitlist.campaign.email.test.ts`

```diff
diff --git aa/tests/waitlist.campaign.email.test.ts bb/tests/waitlist.campaign.email.test.ts
index 8200c34..0f4ffe0 100644
--- aa/tests/waitlist.campaign.email.test.ts
+++ bb/tests/waitlist.campaign.email.test.ts
@@ -69,7 +69,5 @@ describe("Launch campaign email template", () => {

     for (const body of [content.text, content.html]) {
-      expect(body).toContain(
-        "January 13, 2027 through March 31, 2027 inclusive IST",
-      );
+      expect(body).toContain("January 13, 2027 through March 31, 2027 inclusive IST");
       expect(body).not.toContain(
         "January 13, 2027 through April 12, 2027 inclusive IST",
```

### B.71 `tests/waitlist.copy.test.ts`

```diff
diff --git aa/tests/waitlist.copy.test.ts bb/tests/waitlist.copy.test.ts
index 03f8a0a..0970fd0 100644
--- aa/tests/waitlist.copy.test.ts
+++ bb/tests/waitlist.copy.test.ts
@@ -34,7 +34,5 @@ describe("centralized waitlist policy copy", () => {
   it("formats user-facing dates without milliseconds and preserves stored windows", () => {
     expect(WAITLIST_POLICY_COPY.launchDateTimeIst).not.toMatch(/\.\d{3}/);
-    expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).not.toMatch(
-      /\.\d{3}/,
-    );
+    expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).not.toMatch(/\.\d{3}/);
     expect(
       resolveWaitlistPromotionPeriodIst(
@@ -56,8 +54,5 @@ describe("centralized waitlist policy copy", () => {
     ).toBe("January 13, 2027 through April 12, 2027 inclusive IST");
     expect(
-      resolveWaitlistPromotionPeriodIst(
-        "invalid",
-        "2027-04-12T18:30:00.000Z",
-      ),
+      resolveWaitlistPromotionPeriodIst("invalid", "2027-04-12T18:30:00.000Z"),
     ).toBe("January 13, 2027 through April 12, 2027 inclusive IST");
   });
```

### B.72 `tests/waitlist.cross-application-policy-consistency.test.ts`

```diff
diff --git aa/tests/waitlist.cross-application-policy-consistency.test.ts bb/tests/waitlist.cross-application-policy-consistency.test.ts
index 43f8fc8..b65a43b 100644
--- aa/tests/waitlist.cross-application-policy-consistency.test.ts
+++ bb/tests/waitlist.cross-application-policy-consistency.test.ts
@@ -28,6 +28,5 @@ const CANONICAL = {
   launchDateTimeIst: "January 13, 2027, 00:00:00 IST",
   cutoffDateTimeIst: "January 12, 2027, 23:59:59 IST",
-  promotionPeriodIst:
-    "January 13, 2027 through April 12, 2027 inclusive IST",
+  promotionPeriodIst: "January 13, 2027 through April 12, 2027 inclusive IST",
   promotionFeePercent: 5,
   regularPlatformFeeDefaultPercent: 10,
@@ -46,7 +45,5 @@ const customerLaunchStatePath = `${customerRootPath}src/home/launchState.ts`;

 function readStringProperty(source: string, property: string): string {
-  const match = source.match(
-    new RegExp(`${property}:\\s*"([^"]+)"`),
-  );
+  const match = source.match(new RegExp(`${property}:\\s*"([^"]+)"`));
   if (!match) {
     throw new Error(`Missing string property ${property}`);
@@ -80,6 +77,5 @@ describe("cross-application waitlist policy consistency", () => {
       promotionEndsAt: CANONICAL.promotionEndsAt,
       promotionFeePercent: CANONICAL.promotionFeePercent,
-      regularPlatformFeeDefaultPercent:
-        CANONICAL.regularPlatformFeeDefaultPercent,
+      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
       gstPercent: CANONICAL.gstPercent,
       timeZone: "Asia/Kolkata",
@@ -102,6 +98,5 @@ describe("cross-application waitlist policy consistency", () => {
       promotionEndsAt: CANONICAL.promotionEndsAt,
       promotionFeePercent: CANONICAL.promotionFeePercent,
-      regularPlatformFeeDefaultPercent:
-        CANONICAL.regularPlatformFeeDefaultPercent,
+      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
       gstPercent: CANONICAL.gstPercent,
       display: {
@@ -126,6 +121,5 @@ describe("cross-application waitlist policy consistency", () => {
       cutoffRuleUtc: CANONICAL.registrationCutoffAt,
       promotionFeePercent: CANONICAL.promotionFeePercent,
-      regularPlatformFeeDefaultPercent:
-        CANONICAL.regularPlatformFeeDefaultPercent,
+      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
       gstPercent: CANONICAL.gstPercent,
     });
@@ -154,7 +148,5 @@ describe("cross-application waitlist policy consistency", () => {
     );
     const combined = [
-      ...(hasCustomerWorkspace
-        ? [readFileSync(customerLaunchStatePath, "utf8")]
-        : []),
+      ...(hasCustomerWorkspace ? [readFileSync(customerLaunchStatePath, "utf8")] : []),
       ...backendSwagger,
       ...adminSources,
@@ -170,16 +162,10 @@ describe("cross-application waitlist policy consistency", () => {

   it("does not display milliseconds in Backend, Customer, or Admin policy copy", () => {
-    expect(WAITLIST_POLICY_COPY.launchDateTimeIst).toBe(
-      CANONICAL.launchDateTimeIst,
-    );
+    expect(WAITLIST_POLICY_COPY.launchDateTimeIst).toBe(CANONICAL.launchDateTimeIst);
     expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).toBe(
       CANONICAL.cutoffDateTimeIst,
     );
-    expect(WAITLIST_ADMIN_COPY.launchDateTimeIst).toBe(
-      CANONICAL.launchDateTimeIst,
-    );
-    expect(WAITLIST_ADMIN_COPY.cutoffDateTimeIst).toBe(
-      CANONICAL.cutoffDateTimeIst,
-    );
+    expect(WAITLIST_ADMIN_COPY.launchDateTimeIst).toBe(CANONICAL.launchDateTimeIst);
+    expect(WAITLIST_ADMIN_COPY.cutoffDateTimeIst).toBe(CANONICAL.cutoffDateTimeIst);
   });
 });
@@ -192,16 +178,10 @@ describe.skipIf(!hasCustomerWorkspace)(
       const launchStateSource = readFileSync(customerLaunchStatePath, "utf8");

-      expect(readStringProperty(copySource, "timeZone")).toBe(
-        WAITLIST_TIME_ZONE,
-      );
-      expect(readStringProperty(copySource, "launchDate")).toBe(
-        CANONICAL.launchDate,
-      );
+      expect(readStringProperty(copySource, "timeZone")).toBe(WAITLIST_TIME_ZONE);
+      expect(readStringProperty(copySource, "launchDate")).toBe(CANONICAL.launchDate);
       expect(readStringProperty(copySource, "launchDateTimeIst")).toBe(
         CANONICAL.launchDateTimeIst,
       );
-      expect(readStringProperty(copySource, "launchAtIso")).toBe(
-        CANONICAL.launchAt,
-      );
+      expect(readStringProperty(copySource, "launchAtIso")).toBe(CANONICAL.launchAt);
       expect(readStringProperty(copySource, "promotionPeriodIst")).toBe(
         CANONICAL.promotionPeriodIst,
@@ -222,10 +202,8 @@ describe.skipIf(!hasCustomerWorkspace)(
         CANONICAL.promotionFeePercent,
       );
-      expect(
-        readNumberProperty(copySource, "regularPlatformFeeDefaultPercent"),
-      ).toBe(CANONICAL.regularPlatformFeeDefaultPercent);
-      expect(readNumberProperty(copySource, "gstPercent")).toBe(
-        CANONICAL.gstPercent,
+      expect(readNumberProperty(copySource, "regularPlatformFeeDefaultPercent")).toBe(
+        CANONICAL.regularPlatformFeeDefaultPercent,
       );
+      expect(readNumberProperty(copySource, "gstPercent")).toBe(CANONICAL.gstPercent);

       const customerLaunchIsoMatch = launchStateSource.match(
```

### B.73 `tests/waitlist.phase20b.email-normalization.test.ts`

```diff
diff --git aa/tests/waitlist.phase20b.email-normalization.test.ts bb/tests/waitlist.phase20b.email-normalization.test.ts
index 688b6f7..aa255a6 100644
--- aa/tests/waitlist.phase20b.email-normalization.test.ts
+++ bb/tests/waitlist.phase20b.email-normalization.test.ts
@@ -8,13 +8,9 @@ import {
 describe("Phase 20B canonical waitlist email normalization", () => {
   it("trims and lowercases uppercase/mixed-case addresses consistently", () => {
-    expect(normalizeWaitlistEmail("CUSTOMER@EXAMPLE.COM")).toBe(
-      "customer@example.com",
-    );
+    expect(normalizeWaitlistEmail("CUSTOMER@EXAMPLE.COM")).toBe("customer@example.com");
     expect(normalizeWaitlistEmail("  Customer.Mixed@Example.COM  ")).toBe(
       "customer.mixed@example.com",
     );
-    expect(normalizeWaitlistEmail("\tUSER@Example.COM\n")).toBe(
-      "user@example.com",
-    );
+    expect(normalizeWaitlistEmail("\tUSER@Example.COM\n")).toBe("user@example.com");
   });

@@ -35,5 +31,12 @@ describe("Phase 20B canonical waitlist email normalization", () => {

   it("validates syntax through the public registration schema and recipient guard", () => {
-    for (const malformed of ["", "   ", "not-an-email", "a@b", "@example.com", "a b@example.com"]) {
+    for (const malformed of [
+      "",
+      "   ",
+      "not-an-email",
+      "a@b",
+      "@example.com",
+      "a b@example.com",
+    ]) {
       expect(() => normalizeWaitlistEmail(malformed)).not.toThrow();
       expect(
```

### B.74 `tests/waitlist.phase21g.server-lifecycle.test.ts`

```diff
diff --git aa/tests/waitlist.phase21g.server-lifecycle.test.ts bb/tests/waitlist.phase21g.server-lifecycle.test.ts
index 11260f6..22756e2 100644
--- aa/tests/waitlist.phase21g.server-lifecycle.test.ts
+++ bb/tests/waitlist.phase21g.server-lifecycle.test.ts
@@ -72,8 +72,5 @@ describe("Phase 21G isolated Backend worker lifecycle", () => {

       try {
-        await waitForOutput(
-          () => output.includes("Dutt backend listening"),
-          30_000,
-        );
+        await waitForOutput(() => output.includes("Dutt backend listening"), 30_000);
         expect(output).not.toContain("waitlist_campaign_worker_started");
         expect(output).not.toContain("waitlist_campaign_worker_not_started");
```

### B.75 `tests/waitlist.policy-api.test.ts`

```diff
diff --git aa/tests/waitlist.policy-api.test.ts bb/tests/waitlist.policy-api.test.ts
index c6d97d6..be9fd37 100644
--- aa/tests/waitlist.policy-api.test.ts
+++ bb/tests/waitlist.policy-api.test.ts
@@ -9,5 +9,8 @@ describe("Public waitlist policy endpoint", () => {
   it("returns canonical machine-readable and IST display policy without authentication", async () => {
     const repository = new InMemoryWaitlistRegistrationRepository();
-    const service = new WaitlistService(repository, () => new Date("2026-12-15T10:00:00.000Z"));
+    const service = new WaitlistService(
+      repository,
+      () => new Date("2026-12-15T10:00:00.000Z"),
+    );
     const app = createApp({
       waitlistController: new WaitlistController(service),
@@ -33,6 +36,5 @@ describe("Public waitlist policy endpoint", () => {
           launchDateTimeIst: "January 13, 2027, 00:00:00 IST",
           cutoffDateTimeIst: "January 12, 2027, 23:59:59 IST",
-          promotionPeriodIst:
-            "January 13, 2027 through April 12, 2027 inclusive IST",
+          promotionPeriodIst: "January 13, 2027 through April 12, 2027 inclusive IST",
         },
       },
```

### B.76 `tests/waitlist.policy.test.ts`

```diff
diff --git aa/tests/waitlist.policy.test.ts bb/tests/waitlist.policy.test.ts
index 622dc31..8cbff69 100644
--- aa/tests/waitlist.policy.test.ts
+++ bb/tests/waitlist.policy.test.ts
@@ -211,10 +211,6 @@ describe("waitlist eligibility and pricing policy", () => {
     expect(atNewLaunch.eligible).toBe(true);
     expect(atNewLaunch.platformFeePercent).toBe(5);
-    expect(atNewLaunch.promotionStartsAt).toEqual(
-      new Date("2026-12-31T18:30:00.000Z"),
-    );
-    expect(atNewLaunch.promotionEndsAt).toEqual(
-      new Date("2027-03-31T18:30:00.000Z"),
-    );
+    expect(atNewLaunch.promotionStartsAt).toEqual(new Date("2026-12-31T18:30:00.000Z"));
+    expect(atNewLaunch.promotionEndsAt).toEqual(new Date("2027-03-31T18:30:00.000Z"));

     const lastHistoricalInstant = resolveWaitlistPricingPolicy({
@@ -248,7 +244,5 @@ describe("waitlist eligibility and pricing policy", () => {
     expect(duringGlobalWindowAfterStoredExpiry.eligible).toBe(false);
     expect(duringGlobalWindowAfterStoredExpiry.platformFeePercent).toBe(10);
-    expect(duringGlobalWindowAfterStoredExpiry.reason).toBe(
-      "OUTSIDE_PROMOTION_WINDOW",
-    );
+    expect(duringGlobalWindowAfterStoredExpiry.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
   });
```

### B.77 `tests/waitlist.readiness.repository.test.ts`

```diff
diff --git aa/tests/waitlist.readiness.repository.test.ts bb/tests/waitlist.readiness.repository.test.ts
index 4d7d700..230ea12 100644
--- aa/tests/waitlist.readiness.repository.test.ts
+++ bb/tests/waitlist.readiness.repository.test.ts
@@ -41,10 +41,7 @@ const EMPTY_CONFIRMATION_EXTRA = {
 };

-const AUTH_TABLES = [
-  "User",
-  "RefreshToken",
-  "RefreshSession",
-  "RefreshRotation",
-].map((table_name) => ({ table_name }));
+const AUTH_TABLES = ["User", "RefreshToken", "RefreshSession", "RefreshRotation"].map(
+  (table_name) => ({ table_name }),
+);

 const healthySchemaRow = {
@@ -101,9 +98,11 @@ const unreachableSnapshot: WaitlistReadinessDatabaseSnapshot = {
 };

-function createCatalogQuery(options: {
-  authTables?: Array<{ table_name: string }>;
-  schemaRows?: Array<Record<string, unknown>>;
-  schemaError?: Error;
-} = {}) {
+function createCatalogQuery(
+  options: {
+    authTables?: Array<{ table_name: string }>;
+    schemaRows?: Array<Record<string, unknown>>;
+    schemaError?: Error;
+  } = {},
+) {
   const {
     authTables = AUTH_TABLES,
@@ -184,7 +183,5 @@ describe("PrismaWaitlistReadinessRepository", () => {
       authSchemaReady: true,
       waitlistSchemaReady: false,
-      waitlistSchemaBlockers: [
-        WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed,
-      ],
+      waitlistSchemaBlockers: [WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed],
       confirmationEmail: unreachableSnapshot.confirmationEmail,
       campaignRecipients: unreachableSnapshot.campaignRecipients,
@@ -377,6 +374,5 @@ describe("PrismaWaitlistReadinessRepository", () => {
       "unvalidated canonical format constraint",
       { canonical_email_format_constraint_validated: false },
-      WAITLIST_PHASE20B_SCHEMA_BLOCKERS
-        .canonicalEmailFormatConstraintIncompatible,
+      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintIncompatible,
     ],
     [
@@ -386,6 +382,5 @@ describe("PrismaWaitlistReadinessRepository", () => {
           "CHECK (length(btrim(email)) > 0)",
       },
-      WAITLIST_PHASE20B_SCHEMA_BLOCKERS
-        .canonicalEmailFormatConstraintIncompatible,
+      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintIncompatible,
     ],
   ] as const)(
```

### B.78 `tests/waitlist.webhook.security.test.ts`

```diff
diff --git aa/tests/waitlist.webhook.security.test.ts bb/tests/waitlist.webhook.security.test.ts
index 06198dd..3dda5f1 100644
--- aa/tests/waitlist.webhook.security.test.ts
+++ bb/tests/waitlist.webhook.security.test.ts
@@ -27,8 +27,5 @@ function sign(rawBody: string, svixId: string, timestamp: string, secret = SECRE
 }

-function eventPayload(
-  type: string,
-  overrides: Record<string, unknown> = {},
-): string {
+function eventPayload(type: string, overrides: Record<string, unknown> = {}): string {
   return JSON.stringify({
     type,
@@ -54,6 +51,5 @@ function eventInput(
   const rawBody = options.rawBody ?? eventPayload(type);
   const svixId = options.svixId ?? "svix-event-1";
-  const timestamp =
-    options.timestamp ?? String(Math.floor(Date.now() / 1000));
+  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
   return {
     rawBody,
@@ -138,8 +134,5 @@ describe("Phase 21E webhook security regression coverage", () => {
     const app = webhookApp();
     const nowSeconds = Math.floor(Date.now() / 1000);
-    for (const timestamp of [
-      String(nowSeconds - 600),
-      String(nowSeconds + 600),
-    ]) {
+    for (const timestamp of [String(nowSeconds - 600), String(nowSeconds + 600)]) {
       const signed = eventInput("email.delivered", { timestamp });
       const response = await request(app)
```

## Phase 28D Completion Checklist

- [x] All three repositories inspected.
- [x] All nine approved commit groups verified.
- [x] All 443 approved file paths checked (438 present + 5 intentional deletions; 0 mismatches).
- [x] Original repository HEADs verified.
- [x] Original Git configuration preserved (no writes; hooksPath unchanged; identity config unchanged).
- [x] Hook execution chains documented for all repositories.
- [x] All 78 Backend B1 Prettier failures investigated; additionally 28 more approved files across B2/C2/A1 identified (total 106) and analyzed.
- [x] Hook mutation risks classified (lint-staged fix/write/stash, build/typecheck ignored artifact writes, test execution).
- [x] No formatting performed on repo files (in-memory analysis only).
- [x] No lint fixes performed; lint-staged not executed.
- [x] Git identity alternatives investigated; one-shot env mechanism verified read-only.
- [x] No commits created.
- [x] No files staged or unstaged (active indexes SHA-256 unchanged).
- [x] No branches changed.
- [x] No tags changed.
- [x] No remote pushes.
- [x] No source/hook/config files modified (only this Phase 28D report created, untracked).
- [x] Final report created and reviewed.
