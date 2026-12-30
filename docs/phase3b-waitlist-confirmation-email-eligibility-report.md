# Phase 3B — Eligibility-Aware Waitlist Confirmation Email Remediation Report

Date: 2026-12-18  
Repository: `/home/codedrill/dutt/backend`  
Branch (unchanged): `workspace-waitlist-integration-2027`

## Final Verdict

**`ELIGIBILITY-AWARE CONFIRMATION EMAIL IMPLEMENTED — VALIDATION PASSED`**

## 1. Root Cause

Phase 3A found that the confirmation-email path did not consume persisted backend eligibility:

- `WaitlistConfirmationEmailClaim` carried only `id`, `email`, `name`, `attemptNumber`, and `claimToken`; `claimDueConfirmationEmails` did not select `eligibilityStatus` from `WaitlistRegistration` (`src/modules/waitlist/waitlist.registration.repository.ts`).
- `WaitlistConfirmationEmailWorker.processClaim` called `sendWaitlistConfirmationEmail` without any eligibility field.
- `SendWaitlistConfirmationEmailInput` and `buildWaitlistConfirmationEmail` accepted only recipient/app/registration identifiers.
- The confirmation template always rendered the same static promotional bullet (`5% for eligible waitlist registrants`) and promotion-period copy for every recipient, regardless of that registration's persisted `eligibilityStatus`.
- Consequently, an ineligible or unknown/unavailable eligibility registration would still receive the same promotional-copy template (with only a generic "eligible waitlist registrants" qualifier) rather than eligibility-specific wording.

The persisted model already had the authoritative non-null `WaitlistRegistration.eligibilityStatus` field typed as `WaitlistEligibilityStatus` with existing enum values `ELIGIBLE` and `INELIGIBLE` (`prisma/schema.prisma:1924–1927, 1944–1950`). No new state or schema field was needed.

## 2. Files Changed

### Source changes

| File                                                                | Change                                                                                                                                                                                                                                           | Why                                                                                                                                                                                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/waitlist/waitlist.registration.repository.ts`          | Imports `WaitlistEligibilityStatus`; adds `eligibilityStatus` to `WaitlistConfirmationEmailClaim`; selects `eligibilityStatus: true` in `claimDueConfirmationEmails`; returns `eligibilityStatus: row.eligibilityStatus` in each claimed record. | Loads the authoritative, database-persisted eligibility value from the exact registration row being claimed. Claim token/lease/attempt/status logic is otherwise unchanged.                                                 |
| `src/modules/waitlist/waitlist.confirmation-email.worker.ts`        | Passes `eligibilityStatus: claim.eligibilityStatus` into `sendWaitlistConfirmationEmail` in `processClaim`.                                                                                                                                      | Ensures the worker sends the claimed registration's persisted eligibility to the email service/template. Claiming, retry, stale recovery, and completion ownership logic are unchanged.                                     |
| `src/infrastructure/email/email.service.ts`                         | Adds optional `eligibilityStatus?: WaitlistEligibilityStatus \| null` to `SendWaitlistConfirmationEmailInput`; forwards it to `buildWaitlistConfirmationEmail`.                                                                                  | Carries persisted status through the email service while allowing missing/null input to render neutral copy. The Resend idempotency key `waitlist-confirmation-${registrationId}` and provider-call behavior are unchanged. |
| `src/infrastructure/email/templates/waitlist-confirmation-email.ts` | Replaces static promotional bullet copy with strict eligibility-based copy variants (`ELIGIBLE`, `INELIGIBLE`, neutral default), preserving subject, HTML design, escaping, and existing launch/tax/fee context.                                 | Communicates the 5% promotion only for an explicitly `ELIGIBLE` persisted registration; avoids eligibility inference and never defaults to eligible.                                                                        |

### Test/helper changes

| File                                                          | Change                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/helpers/in-memory-waitlist-registration-repository.ts` | Includes `eligibilityStatus: record.eligibilityStatus` in claims returned from the in-memory repository to match the repository contract.                                                                                                                                                                                    |
| `tests/waitlist.confirmation-email.test.ts`                   | Adds eligible, ineligible, missing/null/unrecognized neutral template tests; preserves HTML escaping test; updates EmailService tests for eligible, ineligible, neutral/missing status, exact subject, idempotency key, missing config, and provider error behavior.                                                         |
| `tests/waitlist.confirmation-email.worker.test.ts`            | Asserts worker passes `eligibilityStatus`; adds test loading each row's persisted status (including a mutated persisted `INELIGIBLE` value rather than inferring from registration success); adds retry test confirming persisted status is reloaded on the next claim. Existing claim/retry/stale/concurrency tests remain. |
| `tests/waitlist.registration.repository.test.ts`              | Asserts claims include `eligibilityStatus`; adds test confirming two rows with different persisted statuses yield corresponding `ELIGIBLE`/`INELIGIBLE` claims.                                                                                                                                                              |

### Preserved / not changed

- `prisma/schema.prisma` and all `prisma/migrations/**`: unchanged. No migration was added or run.
- `src/modules/waitlist/waitlist.service.ts`, `waitlist.policy.ts`, `waitlist.time.ts`, `waitlist.constants.ts`, `waitlist.copy.ts`, and registration API/controller/routes/schema: unchanged.
- Pricing, booking, orchestration, payment, and GST calculation files: unchanged.
- Customer Platform: unchanged; no API contract incompatibility was found.
- `.env*` files: not modified or read for secret values.
- Campaign editing: not implemented in this phase (out of scope).

## 3. How Persisted Eligibility Reaches the Template

Flow for each confirmation-email claim:

1. **Authoritative persistence:** Registration creation continues to calculate eligibility server-side via `resolveWaitlistRegistrationEligibilityStatus` and persist `WaitlistRegistration.eligibilityStatus` as `ELIGIBLE` or `INELIGIBLE` (`src/modules/waitlist/waitlist.service.ts:58–72`; `prisma/schema.prisma:1950`).
2. **Claim lookup:** `PrismaWaitlistRegistrationRepository.claimDueConfirmationEmails` now includes `eligibilityStatus: true` in the `waitlistRegistration.findMany` selection (`src/modules/waitlist/waitlist.registration.repository.ts:205–212`) and places `eligibilityStatus: row.eligibilityStatus` on the claimed record only after that row is atomically transitioned from `PENDING` to `SENDING` with its unique claim token (`lines 213–245`).
3. **Worker processing:** `WaitlistConfirmationEmailWorker.processClaim` passes `eligibilityStatus: claim.eligibilityStatus` alongside `to`, `recipientName`, and `registrationId` to `emailSender.sendWaitlistConfirmationEmail` (`src/modules/waitlist/waitlist.confirmation-email.worker.ts:343–349`). Claim, lease, retry, stale recovery, completion token, and idempotency behavior remain unchanged.
4. **EmailService:** `EmailService.sendWaitlistConfirmationEmail` forwards `input.eligibilityStatus` into `buildWaitlistConfirmationEmail` (`src/infrastructure/email/email.service.ts:302–321`).
5. **Template:** `buildWaitlistConfirmationEmail` performs an exact switch on the supplied persisted value (`src/infrastructure/email/templates/waitlist-confirmation-email.ts`):
   - `"ELIGIBLE"` → eligible promotional copy.
   - `"INELIGIBLE"` → non-promotional ineligible copy.
   - Anything else (`undefined`, `null`, missing, or unrecognized value) → neutral copy.
   - The template does not inspect dates, calculate eligibility, trust frontend input, or infer eligibility from registration success.
   - Missing/unknown eligibility can never fall through to the eligible branch.

## 4. Exact Email Behavior

### Common identity and structure

- **Subject:** `` `You're on the ${appName} waitlist` ``; with configured default `APP_NAME=Doot`: **`You're on the Doot waitlist`**.
- Preserves the existing HTML email structure/style: 520px table card, `#f4f6f8` background, orange `#ea580c` app eyebrow, `<h1>You're on the waitlist</h1>`, greeting `Hi {recipientName},`, launch-update closing, and footer. HTML escaping of app name, recipient name, and subject title is preserved.
- All variants confirm: "You're successfully registered on the {appName} waitlist."
- All variants include the application launch date (January 1, 2027 with full IST timestamp), taxes line (`18% GST on the provider quote plus platform fee.`), a fee-basis clarification, and "Watch for further launch updates from us."
- Fee-basis clarification: "Platform fees are calculated on the provider quote, not the final payable amount."

### Eligible (`eligibilityStatus === "ELIGIBLE"`)

Copy explicitly includes:

- Registration confirmation.
- "Your waitlist registration qualifies for the Waitlist launch promotion."
- "You qualify for a reduced 5% platform fee on eligible bookings during the promotion period. This 5% is the platform fee, not a discount on the entire booking amount."
- Application launch date: `January 1, 2027 (January 1, 2027, 00:00:00.000 IST)`
- Promotion period: `January 1 through March 31, 2027, inclusive IST.`
- Regular fee: `runtime-configured platform fee (default 10%) applies when the promotion does not apply.`
- Taxes: `18% GST on the provider quote plus platform fee.`
- Fee-basis note and launch-update closing.

No internal enum strings appear in customer copy.

### Ineligible (`eligibilityStatus === "INELIGIBLE"`)

Copy explicitly includes:

- Registration confirmation.
- "This waitlist registration is not eligible for the Waitlist launch promotion."
- Standard platform fee: `runtime-configured platform fee (default 10%) applies to bookings from this registration.`
- Application launch date, taxes line, fee-basis note, and launch-update closing.

Copy does **not** contain `5%`, `qualifies for`, or `reduced 5%`; it does not imply the promotional benefit is guaranteed, and no internal enum values are exposed.

### Neutral / missing / unknown (`undefined`, `null`, or unrecognized value)

Copy explicitly includes:

- Registration confirmation.
- "Your delivery quote will show the platform fee that applies to your booking."
- Application launch date, taxes line, fee-basis note, and launch-update closing.

Copy does **not** contain `5%`, `qualifies`, `eligible`, `eligible waitlist registrants`, `promotion`, or internal enum strings. It never falls back to eligible wording.

## 5. Tests Executed and Results

No actual emails were sent, no PostgreSQL/database connection was used, and no migrations were executed.

| Check                                                                                                                                                                       | Result                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `npx prettier --check` on all changed source/test files                                                                                                                     | **PASS** — all matched files formatted                                        |
| `npm run typecheck` (`tsc -p tsconfig.json --noEmit`)                                                                                                                       | **PASS** — exit 0                                                             |
| Focused Vitest run: confirmation email template/EmailService, worker, retry, registration repository, registration HTTP, campaign email/worker, policy, pricing integration | **PASS** — 9 files, 106 tests passed                                          |
| All non-PostgreSQL Waitlist tests + `tests/env.waitlist-launch.test.ts` + `tests/helpers/postgres-concurrency-test-database.test.ts`                                        | **PASS** — 20 files, 188 tests passed                                         |
| `npm run lint` (`eslint .`)                                                                                                                                                 | **PASS** — exit 0; 0 errors, 43 pre-existing warnings (none in changed files) |
| `npm run build` (`prisma generate && tsc -p tsconfig.json`)                                                                                                                 | **PASS** — exit 0; Prisma Client generated, TypeScript compiled               |

Coverage added/verified by the new tests:

1. **Eligible promotional wording:** template and EmailService tests assert qualification, reduced 5% platform fee on eligible bookings, promotion period, launch date, regular fee, GST, fee-basis clarification, and "not a discount on the entire booking amount."
2. **Ineligible no-promise wording:** template and EmailService tests assert registration confirmation, negative eligibility statement, standard fee/default 10%, and absence of `5%`/`qualifies for`/`reduced 5%` copy.
3. **Missing/unknown neutral wording:** template tests cover `undefined`, `null`, and an unrecognized runtime value; EmailService test covers omitted eligibility. All assert absence of `5%`, eligibility/qualification wording, and promotion wording; no default-to-eligible path.
4. **Worker persisted eligibility retrieval:** repository claim tests assert `eligibilityStatus` is loaded for distinct persisted rows; worker test asserts per-registration `ELIGIBLE`/`INELIGIBLE` values passed to the sender, including a persisted status mutation rather than inference from successful registration.
5. **Claim/retry behavior preserved:** existing worker tests for duplicate claims, stale recovery, old-token protection, completion updates, bounded backoff, exhaustion, duplicate registration, start/stop, and admin retry pass; new retry test verifies persisted eligibility is reloaded on the next claim after a failed attempt.
6. **Existing confirmation content valid:** tests retain launch date, promotion period, regular fee, GST, HTML structure, and HTML escaping assertions; subject asserted as exact `You're on the Doot waitlist`.
7. **Resend idempotency preserved:** EmailService tests assert `waitlist-confirmation-reg-123` / `waitlist-confirmation-reg-ineligible` / `waitlist-confirmation-reg-neutral` keys remain stable; existing missing-config and provider-error wrapping tests pass.

## 6. Confirmation That Pricing and Registration Logic Were Preserved

The following logic was not modified:

- Registration cutoff validation, `registeredAt` handling, and `410 WAITLIST_REGISTRATION_CLOSED` behavior in `waitlist.service.ts`.
- Server-side persisted eligibility calculation in `waitlist.policy.ts`/`waitlist.service.ts`.
- Waitlist registration uniqueness/duplicate handling and persisted confirmation queue fields in the repository insert path.
- Waitlist time constants/boundaries (inclusive cutoff, launch, promotion start/end), 5% promotional fee, runtime-configurable regular fee default 10%, 18% GST on provider quote plus platform fee, and provider-quote fee basis.
- Pricing policy resolver, orchestration/booking quote pricing, frozen snapshots, payment/refund logic, and Customer Platform API contract.
- Worker claim tokens, leases, conditional stale recovery, retry backoff/max attempts, status transitions, provider message ID recording, and Resend idempotency key derivation.
- Prisma schema and migrations.

Only the claim selection (`eligibilityStatus: true`), claim DTO field, worker payload field, EmailService pass-through field, and confirmation template copy logic were changed to carry the already-persisted status to the email.

## 7. Remaining Database and Provider-Delivery Verification Gaps

- **PostgreSQL integration still not executed:** no database was created/accessed; no migrations were run. The five Waitlist PostgreSQL integration test files / 15 tests (`waitlist.registration.postgres.integration.test.ts`, `waitlist.confirmation-email.postgres.integration.test.ts`, `waitlist.confirmation-email-retry.postgres.integration.test.ts`, `waitlist.readiness.postgres.integration.test.ts`, `waitlist.campaign.postgres.integration.test.ts`) remain unexecuted. Claim query behavior is typechecked and covered with fake/in-memory repositories, but real PostgreSQL round-trip/constraint/concurrency verification remains outstanding.
- **Provider-delivery verification remains outstanding:** no actual Resend API call or email was sent; verified sender/domain, credentials, worker enablement, and production readiness remain unverified. Workers remain default-disabled and require explicit configuration.
- **No PostgreSQL integration coverage is claimed for this phase.**
- Campaign editing remains out of scope and unimplemented.
