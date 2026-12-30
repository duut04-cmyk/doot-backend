# Shiprocket first live lifecycle (Stage 1 infrastructure)

## Controlled database target approval (Stage 3C)

Controlled first-live operator commands **fail closed** unless the active `DATABASE_URL` target is explicitly approved.

| Item                  | Detail                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------- |
| Env var               | `CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID` — must equal the **derived** id (non-secret).   |
| Derivation            | `shiprocket-controlled-first-live-database-guard.ts`                                         |
| Supabase pooler       | `postgresql://postgres.<project_ref>:…@….pooler.supabase.com:…/…` → `supabase:<project_ref>` |
| Supabase direct       | `db.<project_ref>.supabase.co` → `supabase:<project_ref>`                                    |
| Other Postgres        | `postgres:<host>:<port>/<database>`                                                          |
| Unrecognized Supabase | Pooler with username `postgres` only (no `.ref`) → **rejected** (fail closed)                |

**Verify without connecting** (does not print passwords or full URLs):

```bash
npm run verify:controlled-first-live-database-identity
```

Set `CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID` to the printed `id`, then run controlled CLIs.

**Guard runs before** any controlled DB access, `ProviderApiCall` audit rows from preflight, or Shiprocket HTTP in preflight/orchestrate paths. Failure is immediate with no side effects.

There is **no** environment-variable bypass (including `VITEST=true`). All CLI entry points enforce approval.

**Unit tests** mock `assertControlledFirstLiveApprovedDatabase` or call `verifyControlledFirstLiveDatabaseApproval` with explicit URLs so production safeguards are not weakened.

**Not** used for customer APIs or normal orchestration.

### Forbidden database targets (Stage 3J)

When `CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS` is set (comma-separated derived ids), controlled CLIs **fail closed** if `DATABASE_URL` resolves to a listed id.

Disposable Shiprocket lifecycle tests use a **separate** database. See [SHIPROCKET-DEDICATED-TEST-ENVIRONMENT.md](./SHIPROCKET-DEDICATED-TEST-ENVIRONMENT.md):

- `npm run verify:shiprocket-dedicated-test-env`
- `npm run verify:shiprocket-dedicated-test-cleanup`
- `.env.shiprocket-dedicated-test.example`

Pre-pilot `supabase:yihtamqydoecpgpogddf` must appear in the forbidden list for disposable runs.

## Operator finance test isolation (Stage 3D)

Controlled first-live operator STUB payments are persisted with `isOperatorFinanceTest: true` on `Payment`, `Refund`, and `LedgerEntry`. Admin finance reporting excludes these rows by default (`includeTestTransactions=true` to include). Apply migration `20261121120000_operator_finance_test_flags` on the approved pre-pilot database before running operator STUB payment against Supabase.

### Commands that require approval

- `npm run verify:shiprocket-first-live-preflight`
- `npm run verify:shiprocket-controlled-first-live-orchestrate`
- `npm run verify:shiprocket-controlled-first-live-stub-payment`
- `npm run verify:shiprocket-controlled-first-live-order-prep`
- `npm run verify:shiprocket-live-lifecycle` (`scripts/shiprocket-live-lifecycle-runner.ts` — guard runs before `ProviderConfigResolver` and lifecycle phases)

**Assert-only check** (no DB connect; requires matching approval):

```bash
npx tsx scripts/controlled-first-live-database-identity.ts --assert
```

## Default (read-only)

```bash
npx tsx scripts/shiprocket-first-live-lifecycle.ts --stage preflight
# or
npm run verify:shiprocket-first-live-preflight
```

Preflight performs **read-only** Shiprocket HTTP (serviceability GET, wallet GET, auth POST). It does **not** create orders, assign AWBs, or cancel.

Evidence is written to `reports/shiprocket-first-live-tests/<runId>/` (`evidence-report.json`, `timeline.md`, `run-summary.json`).

Historical route comparison data in `docs/SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json` is **not** overwritten.

## Route fixture

Mohali Sector 70 → Chandigarh Sector 22 (coordinates/PINs from live route comparison evidence). Each preflight **re-quotes**; indicative amounts (e.g. INR 105) are not guaranteed charges.

## `SHIPROCKET_AWB_COURIER_POLICY`

| Value                                | Behavior                                                                                                                                                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REQUIRE_QUOTE_COURIER_ID` (default) | Numeric `courier_id` / `courier_company_id` required. Production orchestration unchanged.                                                                                                                               |
| `ALLOW_PROVIDER_DEFAULT_ASSIGN`      | Controlled experiments only: omit `courier_id` on `POST /v1/external/courier/assign/awb` when quote has no id. Post-assign order-show reconciliation required. Does **not** mark Quick quotes as production-`ELIGIBLE`. |

Never send synthetic values (`Shiprocket Quick-0`, names, indexes) as `courier_id`.

## Stage 2 (not authorized here)

Mutating stages require explicit approval:

- `SHIPROCKET_BOOKING_ENABLED=true`
- `SHIPROCKET_PICKUP_LOCATION` (exact seller panel label)
- `I_UNDERSTAND_LIVE_PRODUCTION` (existing live lifecycle)
- `I_UNDERSTAND_FIRST_LIVE_BOOK` (first-live book gate)
- PAID payment + `OPTION_READY` delivery
- `I_UNDERSTAND_CANCEL_ONCE` for cancellation (final mutation)
- Real contact numbers on `apiv2` (no dev phone override)

Booking uses `BookingService.confirm` and existing idempotency — not a parallel implementation.

Use `npm run verify:shiprocket-live-lifecycle` only after explicit Stage 2 approval.

### Book-only lifecycle (no automatic cancellation)

When operational prerequisites are satisfied (`SHIPROCKET_BOOKING_ENABLED=true`, pickup location, PAID `OPTION_READY` delivery, policy env as needed), the **book-only** path uses `--skip-cancellation`. It performs booking via `BookingService.confirm`, then order show and tracking. It does **not** authorize or perform cancellation.

```bash
npm run verify:shiprocket-live-lifecycle -- \
  --execute \
  --confirm-live-host I_UNDERSTAND_LIVE_PRODUCTION \
  --confirm-first-live-book I_UNDERSTAND_FIRST_LIVE_BOOK \
  --skip-cancellation \
  --delivery-id '<uuid>' \
  --delivery-reference '<reference>'
```

`--confirm-first-live-book` is required for book-only execute; `--confirm-live-host` is not a substitute. Omit `--skip-cancellation` to retain the existing full lifecycle (cancel still requires `--confirm-cancel I_UNDERSTAND_CANCEL_ONCE`).

**Not ready to run** until pickup, booking flag, delivery, and policy configuration are explicitly approved.

### Create fixture delivery (customer API only)

Creates one `CREATED` delivery (moh70→chd22) via `POST /api/v1/deliveries`. No orchestration, booking, or payment.

```bash
# Backend must be running (e.g. PORT from .env); uses harness customer shiprocket-first-live@doot.test
npx tsx scripts/shiprocket-controlled-first-live-create-delivery.ts
```

Idempotency key `shiprocket-controlled-first-live-moh70-chd22` prevents duplicate rows on rerun.

### Controlled orchestration (production-INELIGIBLE Quick, missing courier id)

Normal customer `POST …/orchestrate` still requires production **ELIGIBLE** (numeric `courier_id` when required). It does **not** use controlled-test eligibility.

For the Moh70→Chd22 fixture only, an **operator-only** path can persist `OPTION_READY` with a **selected SHIPROCKET** option when:

- `SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED=true` (non-production only)
- `SHIPROCKET_AWB_COURIER_POLICY=ALLOW_PROVIDER_DEFAULT_ASSIGN`
- Delivery matches `shiprocket-first-live-fixture.ts` (coordinates, 1 kg, 10×10×10, qty 1)
- Live quote is serviceable with metadata postcodes **160071** / **160022**
- Production evaluation remains **INELIGIBLE**; persisted evaluation status stays **INELIGIBLE**
- No existing unresolved `ProviderBooking`
- Explicit CLI confirmation (not customer API)

Dry-run (no DB writes):

```bash
npm run verify:shiprocket-controlled-first-live-orchestrate -- \
  --delivery-id '<uuid>'
```

Execute (may call Shiprocket quote HTTP; mutates orchestration + delivery only):

```bash
npm run verify:shiprocket-controlled-first-live-orchestrate -- \
  --execute \
  --confirm-controlled-orchestration I_UNDERSTAND_CONTROLLED_FIRST_LIVE_ORCHESTRATION \
  --delivery-id '<uuid>'
```

Then complete **PAID** payment and use the book-only lifecycle runner (still requires booking env gates).

Validate-only (no Shiprocket HTTP, no DB writes):

```bash
npm run verify:shiprocket-controlled-first-live-orchestrate -- \
  --delivery-id '<uuid>' \
  --validate-only
```

Default dry-run without `--validate-only` may still call live Shiprocket quote HTTP.

### Order payload / pickup address (controlled live attempt)

Adhoc order creation sends **both**:

| Shiprocket field                                            | Source                                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `billing_address`, `billing_phone`, `billing_customer_name` | Delivery **pickup** row (customer pickup at Mohali Sector 70)                                             |
| `shipping_*`                                                | Delivery **drop** row (Chandigarh Sector 22)                                                              |
| `pickup_location`                                           | `SHIPROCKET_PICKUP_LOCATION` — **seller panel label only**; not substituted for `billing_address`         |
| PIN / city / state                                          | Quote metadata from live serviceability (`shiprocketPickupPostcode` / `shiprocketDeliveryPostcode`, etc.) |

There is **no** automatic pickup-location fallback: if `POST …/orders/create/adhoc` rejects pickup/location, the lifecycle stops and redacted `responseBody` is recorded under `reports/shiprocket-live-lifecycle-tests/<runId>/` when the artifact recorder is active.

**Order vs AWB:** `ShiprocketBookingService.createBooking` performs `POST …/orders/create/adhoc` then `POST …/courier/assign/awb` (omitting `courier_id` when policy is `ALLOW_PROVIDER_DEFAULT_ASSIGN`), then order-show reconciliation.

Validate-only prep (no Shiprocket mutations):

```bash
npm run verify:shiprocket-controlled-first-live-order-prep -- --delivery-id '<uuid>'
```

### Operator STUB payment (controlled fixture only)

No customer HTTP route. Default is **validate-only** (no payment row).

```bash
# Validate fixture, controlled selection, and phrase (no DB write; customer gateway may stay Cashfree)
npm run verify:shiprocket-controlled-first-live-stub-payment -- \
  --delivery-id '<uuid>'

# Create Payment via isolated PaymentService("STUB") + auto-PAID (writes Payment row; does not change PAYMENT_GATEWAY)
npm run verify:shiprocket-controlled-first-live-stub-payment -- \
  --execute \
  --delivery-id '<uuid>' \
  --confirm-first-live-book I_UNDERSTAND_FIRST_LIVE_BOOK
```

### Controlled marker migration (deployment order)

1. Confirm the **exact** target database and environment with the operator (do not apply to production unintentionally).
2. Review `prisma/migrations/20261115140000_orchestration_controlled_first_live_marker/migration.sql` (additive `BOOLEAN NOT NULL DEFAULT false`).
3. Apply migration: `npx prisma migrate deploy` on that database only.
4. Verify: `npx prisma migrate status`.
5. Deploy or run application code that matches the migrated schema.

**Warning:** Running the Stage 2D.2+ application against a database **without** `OrchestrationOption.controlledFirstLiveSelection` can fail on orchestration reads/writes. `selectionReason` fallback helps identification logic but does not replace the column for Prisma queries.

## Webhooks and realtime

Webhook ingestion persists `ProviderWebhookEvent`. Customer WebSocket publication is **not** implemented (`TrackingPublicationService` records skip/fail only).

Optional backup: `OPERATIONAL_POLLING_ENABLED=true`.
