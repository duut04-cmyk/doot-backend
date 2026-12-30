#!/usr/bin/env tsx
/**
 * Shiprocket LIVE lifecycle verification runner (default: dry-run preflight only).
 *
 * Usage:
 *   npm run verify:shiprocket-live-lifecycle -- \\
 *     --delivery-reference DOOT-LIVE-TEST-001 \\
 *     --delivery-id <uuid>
 *
 *   # Full execute (book + inspect + track + cancel) requires host and cancel confirmations.
 *
 *   # Book-only execute requires first-live book confirmation and --skip-cancellation.
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const { assertControlledFirstLiveApprovedDatabase } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");

const { runShiprocketLiveLifecycle } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-execute.lib.js");
const { resolveShiprocketLiveLifecycleRunnerInvocation } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-runner.cli.js");
const { providerConfigResolver } =
  await import("../src/modules/provider/adapters/provider-config-resolver.js");
const { bookingService } = await import("../src/modules/booking/booking.service.js");
const { cancellationService } =
  await import("../src/modules/cancellation/cancellation.service.js");
const { providerAdapterExecutor } =
  await import("../src/modules/provider/adapters/provider-adapter-executor.js");
const { deliveryRepository } =
  await import("../src/modules/delivery/delivery.repository.js");
const { bookingRepository } =
  await import("../src/modules/booking/booking.repository.js");
const { cancellationRepository } =
  await import("../src/modules/cancellation/cancellation.repository.js");
const { orchestrationRepository } =
  await import("../src/modules/orchestration/orchestration.repository.js");
const { paymentRepository } =
  await import("../src/modules/payment/payment.repository.js");
const { providerRepository } =
  await import("../src/modules/provider/provider.repository.js");
const { env } = await import("../src/config/env.js");
const {
  SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
  SHIPROCKET_LIVE_CANCEL_CONFIRM_PHRASE,
  SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE,
} =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: true },
      execute: { type: "boolean", default: false },
      "confirm-live-host": { type: "string" },
      "confirm-cancel": { type: "string" },
      "confirm-first-live-book": { type: "string" },
      "skip-cancellation": { type: "boolean", default: false },
      "delivery-reference": { type: "string" },
      "delivery-id": { type: "string" },
      "run-id": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Shiprocket live lifecycle runner (default dry-run).

Options:
  --dry-run (default true unless --execute)
  --execute
  --confirm-live-host ${SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE} (required for --execute)
  --confirm-cancel ${SHIPROCKET_LIVE_CANCEL_CONFIRM_PHRASE} (required when --execute and cancel phase runs)
  --confirm-first-live-book ${SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE} (required with --skip-cancellation on --execute)
  --skip-cancellation (book, order show, and tracking only; does not cancel)
  --delivery-reference <unique reference on delivery row>
  --delivery-id <uuid> (required)
  --run-id <optional unique artifact directory name>

Requires CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID (see verify:controlled-first-live-database-identity).`);
    process.exit(0);
  }

  assertControlledFirstLiveApprovedDatabase();

  const invocation = resolveShiprocketLiveLifecycleRunnerInvocation(
    values,
    `live-${randomUUID()}`,
  );

  const runtime = await providerConfigResolver.resolveByCode("SHIPROCKET");

  const result = await runShiprocketLiveLifecycle(
    {
      bookingService,
      cancellationService,
      adapterExecutor: providerAdapterExecutor,
      deliveryRepo: deliveryRepository,
      bookingRepo: bookingRepository,
      cancellationRepo: cancellationRepository,
      orchestrationRepo: orchestrationRepository,
      paymentRepo: paymentRepository,
      providerRepo: providerRepository,
    },
    {
      ...invocation,
      confirmLiveHost: invocation.confirmLiveHost,
      confirmCancel: invocation.confirmCancel,
      confirmFirstLiveBook: invocation.confirmFirstLiveBook,
      skipCancellation: invocation.skipCancellation,
      shiprocketEnabled: env.SHIPROCKET_ENABLED,
      shiprocketBookingEnabled: env.SHIPROCKET_BOOKING_ENABLED,
      pickupLocation: env.SHIPROCKET_PICKUP_LOCATION,
      provider: {
        code: runtime.providerCode,
        environment: runtime.environment,
        baseUrl: runtime.baseUrl,
        providerId: runtime.providerId,
      },
    },
  );

  console.log(
    JSON.stringify(
      {
        ...result,
        skipCancellation: invocation.skipCancellation,
        note: invocation.dryRun
          ? "No live Shiprocket HTTP calls were made in dry-run."
          : invocation.skipCancellation
            ? "Live book-only execute completed or stopped with recorded artifacts. Cancellation was not attempted."
            : "Live execute completed or stopped with recorded artifacts.",
      },
      null,
      2,
    ),
  );

  if (!result.ok) {
    process.exit(1);
  }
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
