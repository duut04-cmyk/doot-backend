# Phase 28 — Release Candidate and Owner Commit Approval Manifest

**Date:** 2026-12-30  
**Status:** **UNCOMMITTED RELEASE CANDIDATE — OWNER COMMIT APPROVAL REQUIRED — REMOTE CI PENDING**

> No commits, branches, tags, pushes, deployments, real emails/SMS/payments/registrations/campaigns, production changes, workflow behavior changes, staging, or discards were performed in Phase 28. This manifest supersedes the Phase 27 dirty-worktree manifest for current-state counts and exact commit planning; it does not authorize any commit without explicit owner approval.

Companion report: `backend/docs/phase28-controlled-release-candidate-and-ci-verification-report.md`.

## 1. Repository identity and exact state

| Repository          | Branch                                | Exact HEAD SHA                             | Remote                                              | Status rows (-uall) | Unique outstanding paths (incl. Phase 28 docs) | Worktrees                                                                                                                                                                                                                                                |
| ------------------- | ------------------------------------- | ------------------------------------------ | --------------------------------------------------- | ------------------: | ---------------------------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend`           | `workspace-waitlist-integration-2027` | `fbc5ffdfe1333b224ea74d873c51f19f971fe9cf` | `git@github.com:duut04-cmyk/doot-backend.git`       |                 392 |                                            375 | /home/codedrill/dutt/backend [workspace-waitlist-integration-2027 fbc5ffd]; /home/codedrill/dutt/backend-waitlist-integration-2027 [waitlist-integration-2027 fbc5ffd]; /home/codedrill/dutt/backend-waitlist-launch-2027 [waitlist-launch-2027 fbc5ffd] |
| `customer-platform` | `waitlist-integration-2027`           | `96b3d962dabc48a4e4a77fef03aa14ffd439930b` | `git@github-dutt:duut04-cmyk/customer-platform.git` |                 146 |                                            130 | /home/codedrill/dutt/customer-platform [waitlist-integration-2027 96b3d96]; /home/codedrill/dutt/customer-platform-waitlist-launch-2027 [waitlist-launch-2027 4fcef5b]                                                                                   |
| `admin-panel`       | `waitlist-integration-2027`           | `e99fe3e17b8f3306ac9ac82725f0ce816904fb6c` | `git@github.com:duut04-cmyk/duut-admin-panel.git`   |                 217 |                                            207 | /home/codedrill/dutt/admin-panel [waitlist-integration-2027 e99fe3e]; /home/codedrill/dutt/admin-panel-waitlist-launch-2027 [waitlist-launch-2027 fcc3c9b]                                                                                               |

- No tags exist in any repository. No branch/HEAD/ref was changed in Phase 28. Existing dirty worktrees, active indexes, and untracked user work are preserved.
- Phase 28 adds only the two required documentation files listed in this manifest/report (both classified `REQUIRED_DOCUMENTATION`); Backend raw rows therefore move from 390 to 392 and unique paths from 373 to 375 (total unique across all repos 712).

- **Critical active-index hazard:** all three repositories contain stale staged content that is NOT the worktree state. Backend active index has 68 staged paths including deletion of 6 required migrations plus older source/package/schema versions and other staged changes; Customer active index has 51 staged paths including deletion/mismatch of `next.config.ts`, workflows, and source files; Admin active index has 49 staged paths including deletion of `src/lib/auth/adminRefresh.ts` and `src/lib/bff/adminSessionHandlers.ts` plus reversion of `proxyBackendJson.ts` and other auth/session paths. **Never run `git commit` on the active index and never run `git add -A`.** Use the fresh/temporary-index procedure in Section 6.

## 2. Phase 27 manifest reconciliation

- Phase 27 manifest (`docs/phase27-release-candidate-manifest.md`) remains historical reference; its counts (Backend 348 rows/244 untracked, Customer 121/67, Admin 98/150) do not match fresh Phase 28 Git state (raw 392/146/217 after adding two Phase 28 docs; unique 375/130/207) and its required list enumerated only a subset of dirty paths. It also predated final Phase 28 evidence and did not exhaustively classify the broad inherited provider/payment/tracking/UI work or stale index state.

- Phase 28 replaces the manifest with an exhaustive 712-path classification (Appendix A of the report): 375 Backend, 130 Customer, 207 Admin. Phase 27 required items remain included; Phase 24–27 docs are now classified as `REQUIRED_DOCUMENTATION`; generated Shiprocket reports/evidence and unrelated feature work are explicitly excluded or owner-decisioned.

## 3. Exhaustive file classification summary

| Repository          | `REQUIRED_RELEASE` | `REQUIRED_DOCUMENTATION` | `OWNER_DECISION_REQUIRED` | `UNRELATED_USER_CHANGE` | `GENERATED_ARTIFACT` | `EXCLUDED_WITH_JUSTIFICATION` |   Total |
| ------------------- | -----------------: | -----------------------: | ------------------------: | ----------------------: | -------------------: | ----------------------------: | ------: |
| `backend`           |                110 |                       21 |                        96 |                     112 |                   12 |                            24 |     375 |
| `customer-platform` |                 47 |                        5 |                        30 |                       3 |                    0 |                            45 |     130 |
| `admin-panel`       |                 94 |                        3 |                        67 |                       0 |                    0 |                            43 |     207 |
| **Total**           |            **251** |                   **29** |                   **193** |                 **115** |               **12** |                       **112** | **712** |

Classification rules and every path are in Appendix A of the report. Summary definitions: `REQUIRED_RELEASE` = waitlist runtime/UI/API/contracts, direct-email/readiness/security support, 38 ordered migrations, operational-polling retirement, or release CI; `REQUIRED_DOCUMENTATION` = release/operations/CI/audit docs/templates with no secrets; `GENERATED_ARTIFACT` = local Shiprocket evidence/reports; `OWNER_DECISION_REQUIRED` = mixed/shared file or adjacent feature file in current build/test dependency closure requiring owner approval of whole-file inclusion or scoped split; `UNRELATED_USER_CHANGE` = preserved feature/tooling/docs/fixtures/tests outside waitlist scope; `EXCLUDED_WITH_JUSTIFICATION` = stale active-index-only changes or local metadata (`AGENTS.md`).

## 4. Required inclusion preparation and proposed commit plan

**Recommended candidate scope:** for each repository, stage the exact allowlist below = all `REQUIRED_RELEASE` + all `REQUIRED_DOCUMENTATION` + all `OWNER_DECISION_REQUIRED` files except the optional Backend `scripts/preview-waitlist-confirmation-email.ts` (recommended deferred; add only by separate explicit approval). This yields:

| Repository          | Approved staging paths | Actually changed paths vs HEAD | Proposed commit boundary                                                                                                            | Proposed commit message                                                               |
| ------------------- | ---------------------: | -----------------------------: | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `backend`           |                    226 |                            220 | One coordinated per-repo release commit on owner-approved release branch (from current HEAD); no unrelated/generated/excluded paths | `chore(release): prepare waitlist 2027 release candidate and CI verification`         |
| `customer-platform` |                     82 |                             82 | One coordinated per-repo release commit on owner-approved release branch (from current HEAD); no unrelated/generated/excluded paths | `chore(release): prepare waitlist 2027 customer release candidate`                    |
| `admin-panel`       |                    164 |                            164 | One coordinated per-repo release commit on owner-approved release branch (from current HEAD); no unrelated/generated/excluded paths | `chore(release): prepare waitlist 2027 admin recovery and settings release candidate` |

- Backend staging list includes 6 stale-index-only migration paths that already equal HEAD; they produce no diff but are explicitly retained/verified (38/38 manifest). Backend actual changed paths 220; Customer 82; Admin 164. Total approved staging paths 472 (226 + 82 + 164); total changed paths 466.

- All `OWNER_DECISION_REQUIRED` paths require explicit owner approval before staging. If owner declines any shared/dependency-closure file (especially shared config, migration/schema, session/BFF, or app build closure), the scoped candidate must be re-verified from a clean clone and the allowlist/commit plan revised; do not silently split or edit user work.

- Tags/SHAs: **no commit SHAs exist yet and none are invented.** After approval, record exact new SHAs as `<backend-release-sha>`, `<customer-platform-release-sha>`, `<admin-panel-release-sha>` in the owner release record; set Backend repository variables/inputs `WAITLIST_ADMIN_PANEL_SHA` and `WAITLIST_CUSTOMER_PLATFORM_SHA` to the exact immutable SHAs; push and run workflows on a branch matching triggers (recommended `release/waitlist-2027` or existing trigger branches); create tags only after all remote CI gates are green and separately approved (proposed annotated tag pattern `waitlist-2027-rc1`, not created in Phase 28).

### 4.1 Exact Backend staging allowlist (fresh/temporary index only)

```text
.env.example
.github/workflows/ci.yml
README.md
docs/backend-phase24-waitlist-integration-report.md
docs/backend-phase25-disposable-database-release-audit.md
docs/backend-phase26-development-integration-readiness.md
docs/ci.md
docs/phase23f1-backend-git-release-source-recovery-report.md
docs/phase23f2-migration-and-ci-release-integrity-report.md
docs/phase23f3a-owner-approval-release-manifest-and-remediation-plan.md
docs/phase23f3b-approved-release-remediation-and-candidate-build-report.md
docs/phase24-waitlist-architecture-simplification-report.md
docs/phase25-controlled-local-end-to-end-verification-report.md
docs/phase26-production-readiness-and-release-gate-audit-report.md
docs/phase26-release-readiness-baseline.md
docs/phase27-production-operations-and-release-runbook.md
docs/phase27-release-blocker-remediation-and-production-readiness-report.md
docs/phase27-release-candidate-manifest.md
docs/phase28-controlled-release-candidate-and-ci-verification-report.md
docs/phase28-release-candidate-and-commit-approval-manifest.md
docs/phase3a-waitlist-registration-email-readiness-audit.md
docs/phase3b-waitlist-confirmation-email-eligibility-report.md
docs/phase3c-postgresql-development-database-readiness-report.md
package-lock.json
package.json
prisma/migrations/20261114120000_provider_api_audit_observability/migration.sql
prisma/migrations/20261114140000_provider_api_call_webhook_ingress/migration.sql
prisma/migrations/20261115140000_orchestration_controlled_first_live_marker/migration.sql
prisma/migrations/20261121120000_operator_finance_test_flags/migration.sql
prisma/migrations/20261122120000_provider_cost_absorption/migration.sql
prisma/migrations/20261123120000_refund_reconciliation_audit/migration.sql
prisma/migrations/20261124120000_refresh_token_rotation/migration.sql
prisma/migrations/20261125120000_operational_polling_claim/migration.sql
prisma/migrations/20261126120000_refund_reconciliation_scheduler/migration.sql
prisma/migrations/20261127120000_cancellation_active_unique/migration.sql
prisma/migrations/20261215120000_refresh_session_coordination/migration.sql
prisma/migrations/20261216120000_add_waitlist_launch_2027/migration.sql
prisma/migrations/20261216130000_add_waitlist_confirmation_provider_message_id/migration.sql
prisma/migrations/20261216140000_add_waitlist_confirmation_claim_token/migration.sql
prisma/migrations/20261216150000_add_launch_campaign_content/migration.sql
prisma/migrations/20261225190000_phase19kc_confirmation_worker_activation_safety/migration.sql
prisma/migrations/20261228120000_phase20b_automatic_rollout_and_canonical_email/migration.sql
prisma/migrations/20261230120000_add_waitlist_runtime_setting_keys/migration.sql
prisma/schema.prisma
src/app.ts
src/config/cors.config.ts
src/config/development-database-guard.ts
src/config/env.ts
src/config/http-request-logger.ts
src/config/log-redaction.ts
src/config/logger.ts
src/config/swagger.ts
src/core/errors/error-codes.ts
src/core/middleware/dev-request-logger.ts
src/core/middleware/waitlist-rate-limits.ts
src/infrastructure/email/email-delivery.error.ts
src/infrastructure/email/email.service.ts
src/infrastructure/email/resend.client.ts
src/infrastructure/email/templates/waitlist-campaign-email.ts
src/infrastructure/email/templates/waitlist-confirmation-email.ts
src/modules/admin-finance/admin-finance.controller.ts
src/modules/admin-finance/admin-finance.operator-test-scope.ts
src/modules/admin-finance/admin-finance.repository.ts
src/modules/admin-finance/admin-finance.schema.ts
src/modules/admin-finance/admin-finance.service.ts
src/modules/admin-finance/admin-finance.types.ts
src/modules/booking/booking-provider-cost-admin.controller.ts
src/modules/booking/booking-provider-cost-admin.refund.ts
src/modules/booking/booking-provider-cost-admin.review.ts
src/modules/booking/booking-provider-cost-admin.routes.ts
src/modules/booking/booking-provider-cost-admin.service.ts
src/modules/booking/booking-provider-cost-admin.types.ts
src/modules/booking/booking.mapper.ts
src/modules/booking/booking.provider-cost-ledger.ts
src/modules/booking/booking.provider-cost.ts
src/modules/booking/booking.repository.ts
src/modules/booking/booking.service.ts
src/modules/booking/booking.types.ts
src/modules/cancellation/cancellation.eligibility.ts
src/modules/cancellation/cancellation.service.ts
src/modules/delivery/delivery-history.mapper.ts
src/modules/delivery/delivery-history.types.ts
src/modules/delivery/delivery.transitions.ts
src/modules/operations/operational-context.ts
src/modules/operations/operational-polling.lock.ts
src/modules/operations/operational-polling.repository.ts
src/modules/operations/operational-polling.service.ts
src/modules/operations/operational-refresh.service.ts
src/modules/operations/operational.routes.ts
src/modules/operations/scheduled-job.lock.ts
src/modules/orchestration/orchestration.build-provider-evaluation-outcome.ts
src/modules/orchestration/orchestration.constants.ts
src/modules/orchestration/orchestration.mapper.ts
src/modules/orchestration/orchestration.provider-evaluation.ts
src/modules/orchestration/orchestration.repository.ts
src/modules/orchestration/orchestration.service.ts
src/modules/orchestration/orchestration.types.ts
src/modules/payment/gateways/cashfree-payment.gateway.ts
src/modules/payment/gateways/refund-gateway-outcome.ts
src/modules/payment/payment-gateway.config.ts
src/modules/payment/payment.constants.ts
src/modules/payment/payment.repository.ts
src/modules/payment/payment.service.ts
src/modules/payment/payment.types.ts
src/modules/payment/refund-reconciliation.scheduler.ts
src/modules/payment/webhook/payment-webhook.service.ts
src/modules/provider/adapters/bootstrap.ts
src/modules/provider/adapters/provider-adapter-executor.ts
src/modules/provider/adapters/provider-api-extract-ids.ts
src/modules/provider/adapters/provider-api-redaction.ts
src/modules/provider/adapters/provider-http-client.ts
src/modules/provider/adapters/shiprocket/shiprocket-account-statement.parse.ts
src/modules/provider/adapters/shiprocket/shiprocket-account.service.ts
src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.ts
src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.ts
src/modules/provider/adapters/shiprocket/shiprocket-booking.service.ts
src/modules/provider/adapters/shiprocket/shiprocket-cancel.util.ts
src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.ts
src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.ts
src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.ts
src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.ts
src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.ts
src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.ts
src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.serviceability.ts
src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-artifacts.ts
src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.ts
src/modules/provider/adapters/shiprocket/shiprocket-operational-readiness.ts
src/modules/provider/adapters/shiprocket/shiprocket-order-show-charges.parse.ts
src/modules/provider/adapters/shiprocket/shiprocket-pickup-location.ts
src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.ts
src/modules/provider/adapters/shiprocket/shiprocket-provider-cost-absorption.ts
src/modules/provider/adapters/shiprocket/shiprocket-provider.adapter.ts
src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.ts
src/modules/provider/adapters/shiprocket/shiprocket.constants.ts
src/modules/provider/adapters/shiprocket/shiprocket.types.ts
src/modules/provider/provider-api-call.repository.ts
src/modules/provider/provider-api-call.service.ts
src/modules/provider/provider-http-audit-context.ts
src/modules/provider/provider.delivery-link.prisma.ts
src/modules/provider/provider.webhook.repository.ts
src/modules/provider/provider.webhook.types.ts
src/modules/provider/webhook/shiprocket-provider-webhook.service.ts
src/modules/tracking/tracking-publication.service.ts
src/modules/tracking/tracking.service.ts
src/modules/waitlist/waitlist.admin.controller.ts
src/modules/waitlist/waitlist.admin.repository.ts
src/modules/waitlist/waitlist.admin.routes.ts
src/modules/waitlist/waitlist.admin.schema.ts
src/modules/waitlist/waitlist.admin.service.ts
src/modules/waitlist/waitlist.admin.swagger.ts
src/modules/waitlist/waitlist.campaign.controller.ts
src/modules/waitlist/waitlist.campaign.repository.ts
src/modules/waitlist/waitlist.campaign.service.ts
src/modules/waitlist/waitlist.confirmation-email.failures.ts
src/modules/waitlist/waitlist.confirmation-email.policy.ts
src/modules/waitlist/waitlist.constants.ts
src/modules/waitlist/waitlist.controller.ts
src/modules/waitlist/waitlist.copy.ts
src/modules/waitlist/waitlist.direct-email.service.ts
src/modules/waitlist/waitlist.policy.ts
src/modules/waitlist/waitlist.pricing-policy.resolver.ts
src/modules/waitlist/waitlist.readiness.repository.ts
src/modules/waitlist/waitlist.readiness.ts
src/modules/waitlist/waitlist.registration.repository.ts
src/modules/waitlist/waitlist.repository.ts
src/modules/waitlist/waitlist.routes.ts
src/modules/waitlist/waitlist.schema-readiness.ts
src/modules/waitlist/waitlist.schema.ts
src/modules/waitlist/waitlist.service.ts
src/modules/waitlist/waitlist.settings.service.ts
src/modules/waitlist/waitlist.swagger.ts
src/modules/waitlist/waitlist.time.ts
src/modules/waitlist/waitlist.types.ts
src/modules/waitlist/waitlist.webhook.repository.ts
src/modules/waitlist/waitlist.webhook.routes.ts
src/modules/waitlist/waitlist.webhook.service.ts
src/modules/waitlist/waitlist.worker-readiness.ts
src/routes/index.ts
src/server.ts
tests/cashfree-production-config.test.ts
tests/cors.config.test.ts
tests/development-database-guard.test.ts
tests/env.production-safety.test.ts
tests/env.waitlist-launch.test.ts
tests/helpers/email-test-helpers.ts
tests/helpers/in-memory-booking-repository.ts
tests/helpers/in-memory-orchestration-repository.ts
tests/helpers/in-memory-payment-repository.ts
tests/helpers/in-memory-waitlist-admin-repository.ts
tests/helpers/in-memory-waitlist-campaign-repository.ts
tests/helpers/in-memory-waitlist-registration-repository.ts
tests/helpers/safe-production-env.ts
tests/helpers/waitlist-contract-test-database.ts
tests/http-request-logging-redaction.test.ts
tests/operational-polling.lock.test.ts
tests/operational-polling.service.test.ts
tests/rate-limit.redis-and-proxy.test.ts
tests/readyEndpoint.test.ts
tests/resend.client.test.ts
tests/waitlist.admin-retry-direct.test.ts
tests/waitlist.admin.http.test.ts
tests/waitlist.admin.repository.test.ts
tests/waitlist.campaign.email.test.ts
tests/waitlist.campaign.immediate.test.ts
tests/waitlist.campaign.repository.test.ts
tests/waitlist.confirmation-email.test.ts
tests/waitlist.copy.test.ts
tests/waitlist.crash-recovery.test.ts
tests/waitlist.cross-application-policy-consistency.test.ts
tests/waitlist.customer-pricing-response.test.ts
tests/waitlist.direct-email.test.ts
tests/waitlist.operational-settings.test.ts
tests/waitlist.operational-toggle-registration.test.ts
tests/waitlist.phase20b.email-normalization.test.ts
tests/waitlist.phase21g.server-lifecycle.test.ts
tests/waitlist.phase24.postgres.integration.test.ts
tests/waitlist.policy-api.test.ts
tests/waitlist.policy.test.ts
tests/waitlist.pricing-integration.test.ts
tests/waitlist.pricing-policy.resolver.test.ts
tests/waitlist.promotional-pricing-matrix.test.ts
tests/waitlist.rate-limit.test.ts
tests/waitlist.readiness.repository.test.ts
tests/waitlist.registration.test.ts
tests/waitlist.time.test.ts
tests/waitlist.webhook.security.test.ts
```

### 4.2 Exact Customer Platform staging allowlist (fresh/temporary index only)

```text
.env.production.example
.github/workflows/ci.yml
docs/customer-homepage-launch-state-redesign-phase4-report.md
docs/customer-homepage-premium-launch-redesign-phase4c-report.md
docs/customer-waitlist-launch-announcement-phase2-report.md
docs/customer-waitlist-launch-announcement-visibility-audit.md
docs/customer-waitlist-premium-redesign-phase4d-report.md
next.config.ts
package-lock.json
package.json
src/account/components/AccountSummaryCard.tsx
src/api/auth/auth.schemas.ts
src/api/client.retry-after.test.ts
src/api/client.ts
src/api/deliveries/delivery.mapper.ts
src/api/deliveries/delivery.types.ts
src/api/errors.test.ts
src/api/errors.ts
src/api/waitlist/index.ts
src/api/waitlist/waitlist.api.test.ts
src/api/waitlist/waitlist.api.ts
src/api/waitlist/waitlist.constants.ts
src/api/waitlist/waitlist.response.test.ts
src/api/waitlist/waitlist.types.ts
src/api/waitlist/waitlistPolicy.test.ts
src/api/waitlist/waitlistPolicy.ts
src/app/(public)/waitlist/page.test.ts
src/app/(public)/waitlist/page.tsx
src/app/globals.css
src/auth/components/OtpInput.test.ts
src/auth/components/OtpInput.tsx
src/common/components/PhoneCountrySelect.test.ts
src/common/components/PhoneCountrySelect.tsx
src/common/components/PublicPageShell.tsx
src/create-delivery/components/PackagePhotoUpload.tsx
src/create-delivery/components/PricingBreakdown.test.ts
src/create-delivery/components/PricingBreakdown.tsx
src/create-delivery/restore-create-delivery-session.test.ts
src/create-delivery/restore-create-delivery-session.ts
src/dashboard/components/DashboardShell.tsx
src/dashboard/components/DashboardSidebar.test.ts
src/dashboard/components/DashboardSidebar.tsx
src/dashboard/components/DeliveryCard.test.ts
src/dashboard/components/NotificationBell.test.ts
src/dashboard/components/NotificationBell.tsx
src/dashboard/components/UserMenu.tsx
src/deliveries/detail/components/DeliverySummaryHeroCard.test.ts
src/deliveries/detail/components/DeliverySummaryHeroCard.tsx
src/deliveries/map-history-to-delivery.test.ts
src/deliveries/map-history-to-delivery.ts
src/deliveries/pricing-parity.test.ts
src/deliveries/pricing.ts
src/footer/components/Footer.tsx
src/header/components/Header.test.ts
src/header/components/Header.tsx
src/home/components/AudienceSection.tsx
src/home/components/CTA.tsx
src/home/components/Hero.tsx
src/home/components/Home.test.ts
src/home/components/Home.tsx
src/home/components/LaunchAnnouncement.test.ts
src/home/components/LaunchAnnouncement.tsx
src/home/components/LaunchCountdown.tsx
src/home/homeMotion.test.ts
src/home/launchState.test.ts
src/home/launchState.ts
src/lib/security/security-headers.test.ts
src/waitlist/components/WaitlistHero.tsx
src/waitlist/components/WaitlistNextSteps.test.ts
src/waitlist/components/WaitlistNextSteps.tsx
src/waitlist/components/WaitlistPromotionPanel.tsx
src/waitlist/components/WaitlistRegistrationForm.test.ts
src/waitlist/components/WaitlistRegistrationForm.tsx
src/waitlist/index.tsx
src/waitlist/paths.ts
src/waitlist/waitlist.ssr-policy-fallback.test.ts
src/waitlist/waitlistCopy.test.ts
src/waitlist/waitlistCopy.ts
src/waitlist/waitlistForm.test.ts
src/waitlist/waitlistForm.ts
src/waitlist/waitlistRetry.test.ts
src/waitlist/waitlistRetry.ts
```

### 4.3 Exact Admin Panel staging allowlist (fresh/temporary index only)

```text
.env.example
.env.production.example
.github/workflows/ci.yml
.gitignore
docs/ci.md
package-lock.json
package.json
src/app/(admin)/error.tsx
src/app/(admin)/provider-cost-review/page.tsx
src/app/(admin)/waitlist/[registrationId]/page.tsx
src/app/(admin)/waitlist/campaigns/[campaignId]/page.tsx
src/app/(admin)/waitlist/campaigns/page.tsx
src/app/(admin)/waitlist/page.tsx
src/app/api/deliveries/[deliveryId]/cancel/route.ts
src/app/api/provider-cost/[bookingId]/detail/route.ts
src/app/api/provider-cost/[bookingId]/reconcile-statement/route.ts
src/app/api/provider-cost/[bookingId]/resolve-hold/route.ts
src/app/api/provider-cost/review-queue/route.ts
src/app/api/waitlist/[id]/reconciliation/route.ts
src/app/api/waitlist/[id]/recover-confirmation-email/route.ts
src/app/api/waitlist/[id]/retry-confirmation-email/route.ts
src/app/api/waitlist/[id]/route.ts
src/app/api/waitlist/campaigns/[id]/retry-failed/route.ts
src/app/api/waitlist/campaigns/[id]/route.ts
src/app/api/waitlist/campaigns/[id]/start/route.ts
src/app/api/waitlist/campaigns/route.ts
src/app/api/waitlist/policy/route.ts
src/app/api/waitlist/route.ts
src/app/api/waitlist/settings/route.ts
src/app/api/waitlist/stats/route.ts
src/app/api/waitlist/webhook-events/unmatched/route.ts
src/app/api/waitlist/worker-readiness/route.ts
src/common/components/Button.tsx
src/components/AdminServiceUnavailable.tsx
src/components/AdminSessionProvider.tsx
src/components/AdminTopBar.tsx
src/components/AdminUserMenu.tsx
src/components/admin-layout/AdminAppLayout.tsx
src/components/admin-layout/AdminPageConfigContext.tsx
src/components/icons/navIcons.tsx
src/components/navConfig.ts
src/customers/components/CustomerDeliveryHistory.tsx
src/data/deliveryApiTypes.ts
src/data/providerCostReviewTypes.ts
src/data/waitlistTypes.ts
src/deliveries/components/DeliveryBooking.tsx
src/deliveries/deliveryStatus.ts
src/lib/auth/adminSessionCache.ts
src/lib/auth/adminSessionState.ts
src/lib/backendClient.ts
src/lib/bff/adminSessionHandlers.ts
src/lib/bff/providerCostReviewHandlers.ts
src/lib/bff/proxyBackendJson.ts
src/lib/bff/waitlist.ts
src/lib/bff/waitlistHandlers.ts
src/lib/bff/waitlistResponseValidation.ts
src/lib/useAdminSession.ts
src/overview/components/DashboardPageHeader.tsx
src/provider-cost-review/api.ts
src/provider-cost-review/index.tsx
src/provider-cost-review/providerCostReviewState.ts
src/waitlist/api.ts
src/waitlist/campaignForm.ts
src/waitlist/campaignLoad.ts
src/waitlist/campaigns/components/CampaignActionConfirmModal.tsx
src/waitlist/campaigns/components/CampaignAudienceNotice.tsx
src/waitlist/campaigns/components/CampaignDetailPageHeader.tsx
src/waitlist/campaigns/components/CampaignList.tsx
src/waitlist/campaigns/components/CampaignPageHeader.tsx
src/waitlist/campaigns/components/CampaignProgressCards.tsx
src/waitlist/campaigns/components/CampaignRecipientList.tsx
src/waitlist/campaigns/components/CampaignRow.tsx
src/waitlist/campaigns/components/CreateCampaignModal.tsx
src/waitlist/campaigns/detail/CampaignDetailRouteShell.tsx
src/waitlist/campaigns/detail/index.tsx
src/waitlist/campaigns/detail/useCampaignDetail.ts
src/waitlist/campaigns/index.tsx
src/waitlist/components/DeleteWaitlistRegistrationModal.tsx
src/waitlist/components/RecoverConfirmationEmailModal.tsx
src/waitlist/components/RetryConfirmationEmailModal.tsx
src/waitlist/components/WaitlistDetailPageHeader.tsx
src/waitlist/components/WaitlistFilters.tsx
src/waitlist/components/WaitlistOperationalControls.tsx
src/waitlist/components/WaitlistPageHeader.tsx
src/waitlist/components/WaitlistReconciliationPanel.tsx
src/waitlist/components/WaitlistRegistrationDetailCard.tsx
src/waitlist/components/WaitlistRegistrationList.tsx
src/waitlist/components/WaitlistRegistrationRow.tsx
src/waitlist/components/WaitlistStatsCards.tsx
src/waitlist/components/WaitlistStatusPills.tsx
src/waitlist/components/WaitlistWorkerReadinessPanel.tsx
src/waitlist/detail/RegistrationDetailRouteShell.tsx
src/waitlist/detail/index.tsx
src/waitlist/detail/useRegistrationDetail.ts
src/waitlist/index.tsx
src/waitlist/paths.ts
src/waitlist/waitlistCopy.ts
src/waitlist/waitlistFilters.ts
src/waitlist/waitlistLoad.ts
src/waitlist/waitlistPolicy.ts
src/waitlist/waitlistStatus.ts
src/waitlist/waitlistTime.ts
tests/admin-panel-admin-session-refresh.test.ts
tests/admin-panel-auth.lib.test.ts
tests/admin-panel-bff-consistency.test.ts
tests/admin-panel-csrf.lib.test.ts
tests/admin-panel-customer-bff.test.ts
tests/admin-panel-customer-list-metrics.test.ts
tests/admin-panel-delivery-bff.handlers.test.ts
tests/admin-panel-delivery-bff.lib.test.ts
tests/admin-panel-delivery-mappers.test.ts
tests/admin-panel-e2e-auth-cache.test.ts
tests/admin-panel-env-example.test.ts
tests/admin-panel-exclusive-async.test.ts
tests/admin-panel-finance-date-range.test.ts
tests/admin-panel-live-report-mappers.test.ts
tests/admin-panel-middleware.csrf.test.ts
tests/admin-panel-orchestration-bff.handlers.test.ts
tests/admin-panel-orchestration-bff.lib.test.ts
tests/admin-panel-orchestration-history-load.test.ts
tests/admin-panel-orchestration-list-mappers.test.ts
tests/admin-panel-orchestration-mappers.test.ts
tests/admin-panel-orchestration-run-mappers.test.ts
tests/admin-panel-payments-bff.handlers.test.ts
tests/admin-panel-payments-nav.test.ts
tests/admin-panel-payments-section-load.test.ts
tests/admin-panel-paymentsLoad.test.ts
tests/admin-panel-provider-capabilities.test.ts
tests/admin-panel-provider-connection-diagnostics.test.ts
tests/admin-panel-provider-credential-validation.test.ts
tests/admin-panel-provider-list-lifecycle.test.ts
tests/admin-panel-provider-service-validation.test.ts
tests/admin-panel-provider-status-validation.test.ts
tests/admin-panel-provider-update-validation.test.ts
tests/admin-panel-provider-vehicle-validation.test.ts
tests/admin-panel-providers-bff.handlers.test.ts
tests/admin-panel-reporting-bff.handlers.test.ts
tests/admin-panel-reports-load.test.ts
tests/admin-panel-security-headers.test.ts
tests/admin-panel-session-outage.test.ts
tests/admin-panel-session-proxy.test.ts
tests/admin-panel-settings-bff.handlers.test.ts
tests/admin-panel-settings-booking-policies.test.ts
tests/admin-panel-settings-pricing.test.ts
tests/bff-proxy-errors.test.ts
tests/waitlist.api.test.ts
tests/waitlist.bff.test.ts
tests/waitlist.confirmation-retry.test.ts
tests/waitlist.contract.test.ts
tests/waitlist.delete-ui.test.ts
tests/waitlist.detail-rendering.test.ts
tests/waitlist.helpers.test.ts
tests/waitlist.ist-time.test.ts
tests/waitlist.operational-controls.test.ts
tests/waitlist.policy.test.ts
tests/waitlist.reconciliation-panel.test.ts
tests/waitlist.recovery.test.ts
tests/waitlist.reliability.test.ts
tests/waitlist.response-validation.test.ts
tests/waitlist.routes.test.ts
tests/waitlist.ssr-policy-fallback.test.ts
tsconfig.json
tsconfig.test.json
vitest.config.mts
```

## 5. Migration manifest and checksums (38/38)

- Fresh disposable PostgreSQL 16 replay: **38/38 migrations applied, 38/38 checksums match, 0 unfinished/rolled back**; 73 public tables, 293 indexes, 100 FKs; enum includes both `WAITLIST_REGISTRATION_ENABLED` and `WAITLIST_CONFIRMATION_EMAIL_ENABLED`; Phase 24/27 PostgreSQL integration including concurrent recovery **8/8 passed**.
- Manifest SHA-256 digest (sorted `name  sha256` lines): `c02e954eddc213b7732f7ce1daffc18b65a0911860dbc38c6c4d1f0ab68b9f08`; `migration_lock.toml` SHA-256 `99836963713b4f5b269ad49af0ed3d7b0b2e336115c2f92dc9ac683d139d0900`; provider `postgresql`.
- Known P2 drift observed: `prisma migrate diff --script` still emits two `RenameIndex` statements on `WaitlistConfirmationReconciliationEvent` (`actorUserId_createdAt_i` → `..._idx`; `registrationId_createdA` → `..._idx`); no applied migration edited; owner/DB decision remains open.

```text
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
20261230120000_add_waitlist_runtime_setting_keys  862f48a58506aa64407acd0f6a27578f8dec75ece46289c5a59a2c9ff28d556a
```

## 6. Exact owner-approved commit procedure (not executed)

Use a temporary index outside the repository so existing user work and stale active indexes remain untouched. Run only after explicit owner approval of the allowlist and commit messages. Repeat per repository with its allowlist file extracted from Sections 4.1–4.3:

```bash
set -euo pipefail
REPO=/home/codedrill/dutt/<repo>
BACKUP=/tmp/opencode/phase28-owner-commit-$(date -u +%Y%m%dT%H%M%SZ)-<repo>
mkdir -m 700 -p "$BACKUP"
cd "$REPO"
git status --porcelain=v1 -uall > "$BACKUP/status-before.txt"
git diff > "$BACKUP/unstaged.patch"
git diff --cached > "$BACKUP/staged.patch"
cp .git/index "$BACKUP/index.copy"
sha256sum .git/index > "$BACKUP/index.sha256-before.txt"
export GIT_INDEX_FILE="$BACKUP/release.index"
git read-tree HEAD
while IFS= read -r p; do
  [ -z "$p" ] && continue
  git add -A -- "$p"
done < "$BACKUP/allowlist.txt"
# Safety gates before any commit:
! git ls-files | grep -E '(^|/)\.env$'
! git diff --cached --name-only | grep -E '(^|/)\.env$'
! git diff --cached --name-only | grep -E '(\.next/|^dist/|node_modules/|^reports/)'
git diff --cached --name-status > "$BACKUP/commit-diff.txt"
git diff --cached --stat > "$BACKUP/commit-stat.txt"
# Expected changed-path counts: Backend 220, Customer 82, Admin 164.
# Owner review checkpoint: inspect commit-diff.txt and verify no unexpected paths.
# ONLY AFTER OWNER APPROVAL:
# git commit -m '<proposed message>'
# Verify current branch advanced and active index/worktree still preserved; record exact commit SHA.
```

- Do not run `git add -A` without `GIT_INDEX_FILE`, remove, or discard any existing active index; do not use `git reset`, `git checkout -- .`, `git clean`, stash pop/drop, rebase, force-push, or `--no-verify`. Do not create tags until CI passes. Do not include `.env`, `.env.local`, build dirs, caches, logs, or generated reports.

- Rollback consideration: before push, an unwanted approved commit can be reverted/amended only by owner decision; after push, use forward-fix or `git revert <sha>` (never force-push shared branches). Because commits are isolated from unrelated work, rollback does not touch preserved user changes. Database migrations are additive/waitlist-compatible; Phase 27/28 runbooks govern forward-fix/restore and no destructive SQL.

## 7. Owner approval package

Explicit owner approvals required before any commit/push:

- [ ] Approve the exact per-repository allowlists in Sections 4.1–4.3 and proposed commit messages/branch strategy (including explicit whole-file approval for all 193 `OWNER_DECISION_REQUIRED` paths; optional `scripts/preview-waitlist-confirmation-email.ts` recommended deferred).
- [ ] Approve use of temporary index procedure; authorize commits only (not push/tags yet).
- [ ] After commits, provide exact commit SHAs, authorize pushes/release branch/tags, and configure `ADMIN_PANEL_REPO_TOKEN`, `CUSTOMER_PLATFORM_REPO_TOKEN`, `WAITLIST_ADMIN_PANEL_SHA`, `WAITLIST_CUSTOMER_PLATFORM_SHA` for remote CI.
- [ ] Accept or remediate remaining Phase 28 findings (whole-repo Prettier drift, historical index-name drift, server/build source maps/artifact packaging, backend local encryption-key test fixture reuse, unused explicit CI test list entry) and Phase 27 production P0/P1 blockers.
- [ ] Confirm Phase 27 production decisions (privacy/consent/retention, Resend sender/DNS/keys, Cashfree/SMS scope, Redis/proxy/WAF/Admin governance, staging deployment/rollback/monitoring/backup/PITR) remain separately owner-gated; this manifest does not claim production readiness.

Full detail, verification evidence, contract audit, CI audit, remote-CI status, blockers, and exhaustive Appendix A classification are in the Phase 28 report.
