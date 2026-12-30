# Shiprocket dedicated disposable test environment (Stage 3J)

Use a **separate database** for full real Shiprocket order lifecycle testing. **Never** use the pre-pilot Supabase project `supabase:yihtamqydoecpgpogddf` (DOOT-1070 baseline stays frozen there).

## Setup

1. Create a new Supabase project (or isolated Postgres).
2. `npx prisma migrate deploy` on that database only.
3. Seed `SHIPROCKET` provider (`LIVE`) the same way as pre-pilot.
4. Copy `.env.shiprocket-dedicated-test.example` → `.env.shiprocket-dedicated-test`.
5. Set `DATABASE_URL`, run `npm run verify:controlled-first-live-database-identity`, set `CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID` to the printed `id`.
6. Keep `CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS=supabase:yihtamqydoecpgpogddf`.

## Validate environment (no DB connect for guard; no Shiprocket HTTP)

```bash
npm run verify:shiprocket-dedicated-test-env
```

Checks:

- `NODE_ENV` ≠ `production`
- Approved database identity matches `DATABASE_URL`
- Forbidden list includes pre-pilot ref
- Active target is **not** pre-pilot
- Reports `activeCustomerPaymentGateway` (customer path unchanged)

## Fixture pipeline

Start API with test `DATABASE_URL` (load `.env.shiprocket-dedicated-test` or export vars).

| Step            | Command                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create delivery | `npx tsx scripts/shiprocket-controlled-first-live-create-delivery.ts`                                                                                                                 |
| Orchestrate     | `npm run verify:shiprocket-controlled-first-live-orchestrate -- --execute --confirm-controlled-orchestration I_UNDERSTAND_CONTROLLED_FIRST_LIVE_ORCHESTRATION --delivery-id '<uuid>'` |
| Stub PAID       | `npm run verify:shiprocket-controlled-first-live-stub-payment -- --execute --confirm-first-live-book I_UNDERSTAND_FIRST_LIVE_BOOK --delivery-id '<uuid>'`                             |
| Order prep      | `npm run verify:shiprocket-controlled-first-live-order-prep -- --delivery-id '<uuid>'`                                                                                                |
| Live lifecycle  | `npm run verify:shiprocket-live-lifecycle -- --execute ...` (see [SHIPROCKET-FIRST-LIVE-LIFECYCLE.md](./SHIPROCKET-FIRST-LIVE-LIFECYCLE.md))                                          |

Operator STUB payment sets `isOperatorFinanceTest=true`. Admin finance excludes these rows unless `includeTestTransactions=true`.

## Cleanup before DB reset

1. Cancel at Shiprocket (`verify:shiprocket-live-lifecycle` with `--confirm-cancel I_UNDERSTAND_CANCEL_ONCE` or ops cancel per [shiprocket-live-orphan-order-recovery.md](./shiprocket-live-orphan-order-recovery.md)).
2. Read-only gate:

```bash
npm run verify:shiprocket-dedicated-test-cleanup -- --delivery-id '<uuid>'
```

3. Only after `ok: true` and no blockers, reset test DB (`prisma migrate reset` on **test project only**).

## Guards

| Mechanism                                      | Scope                                                                |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| `CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID`   | All controlled first-live CLIs                                       |
| `CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS` | Blocks matching targets when set                                     |
| `assertDisposableShiprocketTestDatabase`       | Dedicated verify + cleanup CLIs; requires forbid list + no pre-pilot |

Pre-pilot controlled work (DOOT-1070) continues **without** forbidden ids set; disposable commands **require** the dedicated env file pattern.
