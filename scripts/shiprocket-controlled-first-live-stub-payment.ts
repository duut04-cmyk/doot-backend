#!/usr/bin/env tsx
/**
 * Operator-only STUB payment for controlled first-live deliveries (fixture moh70-chd22).
 *
 * Default: validate-only (no payment row created). Execute requires --execute and
 * --confirm-first-live-book I_UNDERSTAND_FIRST_LIVE_BOOK.
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const { assertControlledFirstLiveApprovedDatabase } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");

const { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js");
const {
  resolveControlledFirstLiveStubPaymentCliInput,
  runControlledFirstLiveStubPayment,
} =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-stub-payment.lib.js");
const { paymentRepository } =
  await import("../src/modules/payment/payment.repository.js");
const { deliveryRepository } =
  await import("../src/modules/delivery/delivery.repository.js");
const { orchestrationRepository } =
  await import("../src/modules/orchestration/orchestration.repository.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "delivery-id": { type: "string" },
      "customer-id": { type: "string" },
      execute: { type: "boolean", default: false },
      "confirm-first-live-book": { type: "string" },
      "request-id": { type: "string" },
      "idempotency-key": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Controlled first-live operator STUB payment (isolated STUB execute path).

  Default: validate-only — checks fixture, controlled selection, operator phrase; no DB write.
  Customer API gateway (e.g. Cashfree) is unchanged; --execute uses an isolated PaymentService("STUB").

  npx tsx scripts/shiprocket-controlled-first-live-stub-payment.ts --delivery-id <uuid>

Options:
  --validate-only (default when --execute is omitted)
  --execute  Create STUB payment via isolated PaymentService (writes Payment row)
  --confirm-first-live-book ${SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE}  (required with --execute)
  --customer-id  Payer user id (defaults to delivery customer)
  --idempotency-key  Optional payment create idempotency
  --request-id  Correlation id

Requires: NODE_ENV not production, approved database identity, controlled OPTION_READY selection.`);
    return;
  }

  const cli = resolveControlledFirstLiveStubPaymentCliInput({
    deliveryId: values["delivery-id"],
    execute: values.execute,
    validateOnly: !values.execute,
    confirmFirstLiveBook: values["confirm-first-live-book"],
    customerId: values["customer-id"],
    requestId: values["request-id"],
    idempotencyKey: values["idempotency-key"],
  });

  assertControlledFirstLiveApprovedDatabase();

  const result = await runControlledFirstLiveStubPayment({
    cli,
    paymentRepo: paymentRepository,
    deliveryRepo: deliveryRepository,
    orchestrationRepo: orchestrationRepository,
  });

  console.log(
    JSON.stringify(
      {
        ...result,
        note: result.dryRun
          ? "Validate-only; no payment row created."
          : "STUB payment created through PaymentService.",
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Runner failed.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
