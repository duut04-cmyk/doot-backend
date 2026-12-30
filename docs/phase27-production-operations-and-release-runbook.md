# Phase 27 — Production Operations and Release Runbook

**Date:** 2026-12-30
**Architecture baseline:** Phase 24 direct confirmation delivery (no confirmation-email worker, no campaign worker, no operational-polling worker); Phase 25 local real-send E2E; Phase 26 remediation/audit; Phase 27 crash-recovery, readiness security, rate-limit verification, and release-gate documentation.
**Status:** Procedures and checklists are defined below. Infrastructure, provider, and owner-approval items are **NOT COMPLETE** unless explicitly marked verified with evidence. This runbook does not authorize deployment, real email, real SMS, payments, DNS changes, or production access.

---

## 1. Production Deployment Checklist

### Preconditions (all required)

- [ ] Owner-approved release SQL/manifest committed in all three repositories with immutable SHAs/tags and clean trees.
- [ ] All three CI workflows executed successfully on those exact SHAs (not local-only evidence).
- [ ] Dependency audit clean in all repositories (`npm audit --omit=dev --audit-level=high` and full audit).
- [ ] Migration manifest verified (38 migrations, exact SHA-256 list) and fresh disposable replay passed.
- [ ] Production backup/PITR verified and restore rehearsal evidence recorded; production DB preflight completed.
- [ ] Production domains/TLS/DNS configured and verified; production env and secrets provisioned in secret manager.
- [ ] Production Resend sending domain verified with SPF/DKIM/DMARC evidence and approved key permissions.
- [ ] Monitoring/alerting/on-call ownership configured and tested in staging.
- [ ] Staging validation passed (registration, duplicate, closed, email-disabled, mocked failure paths, Admin auth/settings, CSP/CORS, Redis/multi-instance behavior, rollback drill).
- [ ] Owner approval for `WAITLIST_LAUNCH_ENABLED=true` and public traffic explicitly recorded.

### Deployment order (after approvals; no partial/public exposure)

1. Record maintenance window, release commander, rollback authority, and exact artifact checksums/SHAs.
2. Confirm production backup/PITR marker and DB read-only preflight; apply only approved pending migrations via `prisma migrate deploy` using `DIRECT_URL`; stop on first error.
3. Verify migration count/checksums/enum/schema/constraints and data-preservation counts.
4. Deploy Backend with production configuration validated; keep public traffic gated. Verify `/health`, minimal `/ready`, `/api/v1/waitlist/policy`, CORS/security headers, and safe logs.
5. Deploy Customer Platform built with production HTTPS `NEXT_PUBLIC_API_BASE_URL` including `/api/v1`; verify domain/TLS/HSTS/CSP, `/waitlist` hydration/render, SEO metadata, no console errors.
6. Deploy Admin Panel with server-only `BACKEND_API_URL` origin (no `/api/v1`/path); verify login/session/CSRF/role enforcement, settings persistence, waitlist diagnostics, edge/access restriction.
7. Keep public registration closed/gated until monitoring, Admin controls, and approved smoke checks are complete; confirm Admin `registrationEnabled` and `confirmationEmailsEnabled` intended states before opening.
8. Open public traffic only with explicit approval; retain rollback commander on standby.
9. Record deployment evidence (no secrets): SHAs/checksums, migration log, smoke results, env key names, alert verification, exceptions.

---

## 2. Production Environment Variable Checklist

Values must be supplied from the production secret manager; never paste values into tickets, logs, reports, or chat.

### Backend (required/conditional)

- [ ] `NODE_ENV=production`
- [ ] `PORT` (platform-provided) and `TRUST_PROXY_HOPS` matching the actual proxy chain
- [ ] `DATABASE_URL` (runtime pooler/role, TLS), `DIRECT_URL` (migration direct role)
- [ ] `JWT_ACCESS_SECRET` (>=32 random chars), `JWT_ACCESS_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN_DAYS`, password-reset/OTP lifetime values
- [ ] `RESEND_API_KEY` (production sending key), `EMAIL_FROM` **or** `RESEND_FROM_EMAIL` (one canonical verified sender; code prefers `EMAIL_FROM`)
- [ ] `FRONTEND_URL`, `ADMIN_FRONTEND_URL` exact HTTPS production origins (no path/trailing slash/wildcard/credentials)
- [ ] `WAITLIST_LAUNCH_ENABLED=true` only after launch approval; runtime registration/email availability via Admin settings (`PlatformRuntimeSetting`)
- [ ] `WAITLIST_RESEND_WEBHOOK_ENABLED` / `RESEND_WEBHOOK_SECRET` only if delivery webhook tracking is approved and configured
- [ ] `REDIS_URL` if multiple Backend instances or shared/edge rate limits are not otherwise provided; verify connectivity
- [ ] `PAYMENT_GATEWAY` / `CASHFREE_*` per Section 11 scope decision
- [ ] `SMS_PROVIDER` / `MSG91_*` or `TWILIO_*` per Section 11 scope decision
- [ ] Provider credentials only as needed (`SHIPROCKET_*`, `GOOGLE_*`, `R2_*`, provider encryption key)
- [ ] Confirm no dev/mock/test flags (`ENABLE_MOCK_PROVIDER_ADAPTER`, `ENABLE_DEV_DELIVERY_SIMULATE`, `EXPOSE_OTP_FOR_CERTIFICATION`, `ORCHESTRATION_MOCK_ONLY`, `SMS_OTP_RECIPIENT_OVERRIDE`, `ENABLE_TEST_SMS_ENDPOINT`) are enabled
- [ ] Confirm no retired worker/rollout/operational-polling env variables are defined or required

### Customer Platform

- [ ] `NEXT_PUBLIC_API_BASE_URL=https://<API_HOST>/api/v1` (HTTPS, includes `/api/v1`, no localhost)
- [ ] Public browser flags only as intended (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`, maps key, Cashfree checkout public flags, delivery polling values)
- [ ] `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` server-only if package-photo upload is enabled
- [ ] No `.env.local`, localhost URLs, test keys, or server-only secrets in build artifacts; exclude `.next/cache`

### Admin Panel

- [ ] `BACKEND_API_URL=https://<API_HOST>` (server-only origin without `/api/v1` or path)
- [ ] Optional `BACKEND_REQUEST_TIMEOUT_MS` (positive integer; default 15000)
- [ ] No `NEXT_PUBLIC_BACKEND_*` secret exposure; no local test credentials/fixtures; production ADMIN account provisioned separately

---

## 3. Secret Manager Checklist

- [ ] Owner and backup owner assigned for each secret group; rotation procedure documented.
- [ ] Backend secrets: `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `PROVIDER_CREDENTIALS_ENCRYPTION_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` (if used), Cashfree production credentials, SMS credentials, Shiprocket/Google/R2 credentials only if enabled, Redis URL if used.
- [ ] Customer server-only secrets: `R2_*` credentials if upload enabled; public `NEXT_PUBLIC_*` values stored as build/runtime config (not secret).
- [ ] Admin has no backend secret; only server runtime `BACKEND_API_URL` and operator credentials managed outside source.
- [ ] Access restricted to deployment/runtime service identities; no local `.env` copied to servers/artifacts; secret values never printed in CI/logs/reports.
- [ ] Rotation/revocation tested in staging; compromised-secret runbook ready.
- [ ] Production Resend key scope/domain permission confirmed; key not shared with local/test environments.

---

## 4. Database Backup and Restore Runbook

### Local disposable rehearsal completed in Phase 27

- Backup of permitted local disposable DB `doot_pg_concurrency_test`: `/tmp/opencode/phase27-local-db-backup-doot_pg_concurrency_test-20261230T070905Z.dump` (312,434 bytes, mode 0600, SHA-256 `0835fac59d566c71b20cff42f6ae70c74f388c92792fe09663bb6dd4c807716a`, 605 list entries).
- Restored into a fresh isolated PostgreSQL 16 container (new database, never over an existing DB): `pg_restore --exit-on-error` succeeded; 38 migrations, 0 unfinished/rolled back, 73 public tables, 293 indexes, 100 FKs, 2 waitlist rows both SENT, runtime setting `WAITLIST_CONFIRMATION_EMAIL_ENABLED=1 v2`, 2 runtime-setting audits, 1 campaign. Container removed after test.
- This proves local backup/restore mechanics only; it does not prove production backup/PITR capability.

### Production requirements (BLOCKED_BY_OWNER until evidence supplied)

- [ ] Backup frequency and retention approved by DB/infrastructure owner (recommend automated daily snapshots + provider PITR if available; tune with business owner).
- [ ] PITR availability and retention window verified with actual provider evidence; RPO/RTO explicitly approved.
- [ ] Encryption at rest/in transit, backup access controls, and restore-role separation verified.
- [ ] Restore rehearsal performed against an isolated fresh instance (never overwrite existing production DB); verify migration count/checksums, schema/tables/indexes/constraints, waitlist rows, runtime settings, audit records, critical counts.
- [ ] Recovery procedure documented: declare incident, freeze writes/workers (none for waitlist; pause Admin/traffic), capture evidence, restore to isolated instance, validate, obtain owner approval for controlled cutover; prefer forward-fix for schema issues.
- [ ] Backup failure alerting/monitoring configured (see Section 6).

---

## 5. Email Delivery Failure and Recovery Runbook

### Architecture

- Confirmation email is attempted directly during the public registration request after the registration transaction commits. No background confirmation-email worker or campaign worker exists. Campaign start/retry is also immediate on the admin request path.
- Provider idempotency key for confirmation: `waitlist-confirmation-${registrationId}`; campaign: `waitlist-campaign-${campaignId}-${recipientId}`. Safe retry window is 24 hours minus 1 hour safety margin (23 hours from `confirmationEmailFirstSubmittedAt`).

### Failure states

- **Definitive failure:** `FAILED` with explicit error code (`EMAIL_DELIVERY_PERMANENT`, `RATE_LIMITED`, `RETRYABLE`, etc.). Admin may use retry for eligible FAILED rows; provider idempotency/safe window enforced.
- **Ambiguous outcome:** timeout, network failure, malformed/missing provider ID, concurrent idempotent request, accepted-but-persistence-failed, or interrupted post-submission recovery -> `FAILED` with an ambiguous error code and `confirmationEmailDisplayState=RECONCILIATION_REQUIRED`. Never resend automatically; ordinary Admin retry rejects it.
- **Crash before submission:** row remains `PENDING` with attempts=0/no submission identity, or stale `SENDING` with pre-submission marker only. After the 5-minute stale recovery window, an authenticated Admin can invoke `POST /api/v1/admin/waitlist/:id/recover-confirmation-email` (Admin Panel: **Recover confirmation email** on detail page). It safely resets to `PENDING` and performs one direct attempt through the provider; atomic claim prevents concurrent duplicate delivery; active rows are rejected with `WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS`.
- **Crash after submission began / provider outcome unknown:** stale `SENDING` with submission-in-progress/fingerprint is marked `FAILED` with `EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS`; no resend. Admin detail shows reconciliation panel and error details.
- **Provider accepted but persistence failed:** direct service tries to store `EMAIL_DELIVERY_ACCEPTED_PERSISTENCE_FAILED` with provider message ID; if that fails too, stale recovery marks `FAILED` ambiguous without provider ID. No auto resend.
- **DB update succeeds, client loses response:** row is `SENT`; duplicate registration returns `ALREADY_REGISTERED` + `NOT_SENT`; no second send.

### Resend lookup/idempotency evidence

- Installed `resend` SDK (`6.28.0`) exposes `emails.send` with optional `idempotencyKey` request option, plus `emails.get(id)` and `emails.list(options)` methods (imported type definitions inspected locally). This does **not** prove production API-key permissions or that list filtering by idempotency key is available; no live provider lookup was performed.
- Production operator procedure for ambiguous rows:
  1. Do not call `retry-confirmation-email` for ambiguous rows; it will be rejected.
  2. Using the provider dashboard (or an authorized operator API call with appropriate permission and approved scope), search for the message by recipient, sending time, subject, and provider message ID if available; never modify DNS/secrets or send a test.
  3. Validate evidence in Admin and use `POST /api/v1/admin/waitlist/:id/reconciliation`:
     - Provider acceptance confirmed with provider message ID -> `CONFIRM_PROVIDER_ACCEPTED` (persists SENT/provider ID; no resend).
     - Provider confirms not accepted (and no provider ID) -> `CONFIRM_NOT_ACCEPTED` (FAILED `EMAIL_DELIVERY_NOT_ACCEPTED_CONFIRMED`; ordinary retry remains subject to safe window/legacy checks).
     - Evidence insufficient/uncertain -> `KEEP_BLOCKED`; retain audit trail; never resend.
  4. If recovery marks `LEGACY_REVIEW_REQUIRED`, `PAYLOAD_MISMATCH`, or `IDEMPOTENCY_WINDOW_EXPIRED`, do not bypass; owner review is required.
- Admin recovery is audited in structured logs (`waitlist_admin_confirmation_email_recovery` with actor/registration/safe outcome) and existing reconciliation audit rows; retained DB history is never deleted by recovery.
- For confirmed pre-submission stale failures without provider acceptance risk, Admin recovery can perform a single provider attempt without violating no-auto-resend.

### Operational responses

- **Resend API failure:** check structured failure classification, provider status/credentials without printing secrets, pause public registration via Admin control if spike; ambiguous rows require reconciliation.
- **Provider timeout:** treated as ambiguous; never assume rejection/success; use reconciliation.
- **Provider rate limit:** direct registration may return `FAILED`/ambiguous; avoid retries until rate limit clears; Admin safe retry only for non-ambiguous FAILED within window.
- **Campaign failure:** immediate delivery marks failed recipients; admin explicitly retries failed recipients; never launch real campaign without separate approval.

---

## 6. Monitoring and Alerting Runbook

**Current implementation status:** application exposes `/health`, minimal public `/ready`, authenticated Admin readiness/detail/audit views, and structured safe logs, but **no external monitoring accounts, dashboards, alert rules, or on-call routing are configured in the repositories or verified**. Owner/infrastructure action is required before release.

| Signal                                  | What to monitor                                                                                            | Recommended monitor/provider                                                   | Suggested threshold                                                     | Alert destination                  | Responsible owner    | Current status                                                        | Evidence required                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ---------------------------------- | -------------------- | --------------------------------------------------------------------- | ----------------------------------------------------- |
| Backend availability                    | Process up, `/health`, HTTP availability                                                                   | Platform health checks / uptime probe                                          | 2–3 consecutive failures (~1–2 min)                                     | On-call dev + platform pager       | DevOps/Backend owner | App endpoint exists; external checks NOT CONFIGURED                   | Screenshot/config + test alert                        |
| Public readiness                        | `/ready` HTTP status/minimal summary                                                                       | External synthetic probe                                                       | 503 for >2–3 min when traffic expected                                  | On-call + release incident channel | DevOps               | Endpoint minimal/cached; external alert NOT CONFIGURED                | Probe config + alert test                             |
| API error rates                         | 5xx %, request latency, error logs                                                                         | Platform APM/log platform                                                      | 5xx >1–2% over 5 min or p95 latency breach                              | On-call dev                        | Backend/DevOps       | Structured logs exist; APM NOT CONFIGURED                             | Dashboard/alert rule + test                           |
| Registration failures                   | 4xx/5xx or error codes on `POST /api/v1/waitlist`, unusual 429s                                            | Log/metrics platform                                                           | Error/429 spike over baseline; 5xx on any sustained period              | Backend on-call                    | Backend              | Logs/DB stats; alerts NOT CONFIGURED                                  | Query/alert rule                                      |
| Confirmation-email failures             | `confirmationEmailStatus=FAILED`, failure codes, direct send logs                                          | DB/readiness metrics + log alerts                                              | Any new FAILED spike; any reconciliation-required count >0 pages        | Backend on-call + email owner      | Backend/Email Ops    | Logs/Admin/DB fields exist; alerts NOT CONFIGURED                     | Alert rule + test                                     |
| Ambiguous delivery                      | `EMAIL_DELIVERY_*_AMBIGUOUS`, `RECONCILIATION_REQUIRED`, interrupted recovery, accepted-persistence-failed | Structured log alert + authenticated readiness (`reconciliationRequiredCount`) | Immediate page on first event                                           | Incident owner + Backend on-call   | Backend/Email Ops    | Logs/Admin readiness show counts; alert NOT CONFIGURED                | Alert test + on-call procedure                        |
| Database connectivity                   | `/ready` 503, Prisma connectivity errors, DB provider status                                               | Platform DB metrics + synthetic readiness probe                                | Any sustained connection failure >1–2 min                               | DB on-call + Backend on-call       | DB/DevOps            | `/ready` detects; external alert NOT CONFIGURED                       | DB alert config + failover test                       |
| DB storage/capacity                     | Disk/IO/connections/backup status                                                                          | Database provider metrics                                                      | >75–80% disk/connections, backup failure                                | DB on-call                         | DB/DevOps            | Provider-dependent; NOT VERIFIED                                      | Provider dashboard/alert config                       |
| Authentication/authorization failures   | Auth 401/403/429 rates, refresh reuse/session revoke logs, Admin login failures                            | Log/metrics alerts                                                             | Sustained spike or repeated reuse detection                             | Security/Backend on-call           | Security/Backend     | Safe logs/tests exist; alert NOT CONFIGURED                           | Rule/threshold + response drill                       |
| Admin API failures                      | BFF/Backend admin 4xx/5xx, 401/403 spikes, settings mutation failures                                      | Platform/log alert                                                             | Any sustained 5xx or admin outage; unauthorized spike                   | Security/Admin owner               | Admin/Backend        | Logs/tests exist; alert NOT CONFIGURED                                | Rule + alert test                                     |
| Payment provider failures (if in scope) | Cashfree API errors/webhook failures/refund reconciliation                                                 | Platform/log/DB alerts                                                         | Provider error spike/webhook failure/refund backlog                     | Payments on-call + Backend         | Payments/Backend     | Tests/logs exist; scope/credentials/alerts NOT VERIFIED               | Scope approval + sandbox/prod validation + alert test |
| Rate-limit events                       | 429 counts, Redis fallback errors (`rate_limit_redis_failed_falling_back_to_memory`)                       | Log/metrics alerts                                                             | Redis fallback any occurrence in multi-instance prod; unusual 429 surge | Backend/DevOps                     | Backend/DevOps       | Redis store/tests exist; alert NOT CONFIGURED                         | Redis topology + alert rule                           |
| Unexpected restarts                     | Platform restart/crash-loop events                                                                         | Hosting provider events/logs                                                   | Any crash-loop or repeated restart                                      | Platform/Backend on-call           | DevOps               | Graceful shutdown code exists; external restart alerts NOT CONFIGURED | Provider alert config                                 |

### Alert destinations / on-call

- Destination channels, pager/email/Slack/sms routing, escalation tiers, and named on-call owners are **not currently configured/verified**; owner must provide and test before release. No external accounts or alert destinations were created in Phase 27.

---

## 7. Incident Response Runbook

**Roles:** Incident Commander (release/owner delegate), Backend on-call, Customer Platform on-call, Admin Panel on-call, DB owner, Security owner, Infrastructure/DevOps, Communications owner. Names/contacts must be supplied by owner; none are recorded in code.

**Severity/notification:** SEV1 = public outage/security breach/data loss/unsafe email/payment; immediate page + incident channel; SEV2 = degraded feature/no data loss; page within business SLA; SEV3 = minor issue; ticket.

### Common procedures

1. **Detect/declare:** record time, signal, impact; assign Incident Commander; preserve logs/DB evidence (do not delete rows/messages).
2. **Contain:** disable public registration or confirmation emails through authenticated Admin settings when appropriate; restrict traffic at edge; pause/rollback deployment. There is no background worker to disable.
3. **Diagnose:** use `/health`, minimal public `/ready`, authenticated Admin readiness/detail, safe structured logs with request ID; never print secrets/tokens/PII.
4. **Recover:** apply documented rollback/forward-fix/DB restore procedure with owner authorization; for ambiguous email, use reconciliation evidence only.
5. **Verify:** health/readiness, policy/CORS, waitlist registration/duplicate/closed controls using mocked/staging not real sends unless separately approved, Admin auth/settings, DB integrity counts/constraints.
6. **Close:** timeline, root cause, corrective actions, evidence; keep launch/workers/campaign gates closed until re-approved.

### Specific scenarios

- **Backend downtime:** platform restarts/redeploy previous known-good artifact (once available); verify `/health`, minimal `/ready`, policy, DB; inspect crash logs.
- **DB outage/corruption:** fail closed (503), stop writes/public traffic, contact DB provider; restore/PITR only via approved runbook to isolated instance then controlled cutover.
- **Resend failure/timeout/ambiguous:** follow Section 5; do not auto-resend; stop campaign/public registration if systemic.
- **Invalid env config:** app fails fast at startup with safe error; correct via secret manager/deployment config, redeploy; never lower `NODE_ENV` or disable validation to force start.
- **Migration failure:** stop writes/deployment, preserve `_prisma_migrations`/logs/locks, forward-fix or approved restore; do not rerun blindly/reset.
- **Security incident:** contain traffic, revoke compromised credentials via approved secret process, preserve audit/log evidence, notify security owner; no secrets in reports.

---

## 8. Deployment Rollback Runbook

- **Preconditions:** known-good previous artifact SHAs/checksums and database compatibility reviewed; rollback commander named.
- **Trigger:** critical availability/security/data-integrity regression or failed migration verification.
- **Order:** contain traffic/public gate → roll back frontends independently if Backend compatible → roll back Backend to previous approved artifact if needed → do not drop columns/enum values or run destructive SQL.
- **Database:** migrations are additive (new migration adds enum values only); prefer forward-fix or restore-approved-backup only for corruption/partial failure. Preserve Phase 25/local data; never delete registrations or reconciliation history.
- **Verify:** health/readiness, policy/CORS, registration/duplicate/closed controls, Admin auth/settings, DB counts/constraints, logs; communicate and record incident timeline.
- **Current gap:** no deployment artifacts/known-good release SHAs or automated deployment pipeline exist yet; rollback runbook cannot be rehearsed until release baseline is approved/committed.

---

## 9. Migration Execution and Rollback Strategy

- 38 ordered migrations, PostgreSQL provider; new Phase 24 migration adds only `PlatformRuntimeSettingKey` enum values (`WAITLIST_REGISTRATION_ENABLED`, `WAITLIST_CONFIRMATION_EMAIL_ENABLED`) with `ADD VALUE IF NOT EXISTS`.
- Fresh disposable PostgreSQL 16 replay passed 38/38 with 38/38 checksum matches; Phase 24 integration suite (including Phase 27 recovery concurrency tests) passed 8/8.
- **Known drift:** `prisma migrate diff` from fresh migrated DB to schema reports two historic index-name truncation differences on `WaitlistConfirmationReconciliationEvent`; do not edit applied migrations; owner/DB decision required (forward rename migration or documented acceptance).
- Historical migrations include 1 password-reset table drop, 4 phone-column drops, and 1 refresh-token backfill; existing production DB preflight must account for them.
- Production procedure:
  1. Preflight read-only `_prisma_migrations`, schema/constraints/counts, active sessions/locks; capture backup/PITR marker.
  2. Freeze traffic/writes; apply only approved pending migrations via `npx prisma migrate deploy` using `DIRECT_URL` migration role; never `migrate dev`/`db push`/reset in production.
  3. Stop immediately on error; inspect exact migration/log; do not retry blindly.
  4. Verify 38 rows/checksums, enum values, schema/diff expectations, data counts, health/readiness.
  5. Rollback strategy: additive enum/columns are compatible with previous app; prefer forward-fix; destructive rollback/restore only via DB owner incident process and verified backup/PITR in isolated instance.

---

## 10. Release Approval Checklist

- [ ] Phase 27 final report reviewed; P0/P1 blockers closed or explicitly risk-accepted by owner.
- [ ] Release candidate manifest reviewed; clean committed SHAs/tags exist; remote CI green on exact SHAs.
- [ ] Dependency audit clean (0 vulnerabilities) and lockfiles consistent.
- [ ] Migrations exactly 38 with checksums; fresh replay and production preflight/backup verified.
- [ ] Production env/secrets/domains/TLS/DNS verified by owner; no localhost/test values/secrets in artifacts.
- [ ] Resend production sender domain/SPF/DKIM/DMARC/API key permissions verified; email recovery/reconciliation operator access proven.
- [ ] Monitoring/alerting/on-call proven in staging; backup/PITR restore rehearsal proven for production; incident/rollback roles named.
- [ ] Cashfree/SMS launch scope decided and configured/validated if included; if excluded, startup scope change and security review approved.
- [ ] Privacy/legal/product decisions (Section 14 of Phase 27 report) approved; no legal compliance claimed by engineering.
- [ ] Staging validation and approved smoke plan complete; explicit owner deployment authorization recorded.
- [ ] `WAITLIST_LAUNCH_ENABLED=true` and public traffic only enabled after all above; campaign remains disabled unless separately approved.
