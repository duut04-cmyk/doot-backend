#!/usr/bin/env tsx
/**
 * Controlled Shiprocket first-live orchestration (Moh70→Chd22 fixture only).
 * Default: dry-run validation without DB mutations. Does not call booking/cancel APIs.
 *
 * Execute path may call Shiprocket quote/serviceability via orchestration evaluation only.
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const { initializeProviderAdapters } =
  await import("../src/modules/provider/adapters/bootstrap.js");
initializeProviderAdapters();

const { assertControlledFirstLiveApprovedDatabase } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");

const { ShiprocketControlledFirstLiveOrchestrationService } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-orchestration.service.js");
const { deliveryRepository } =
  await import("../src/modules/delivery/delivery.repository.js");
const { orchestrationRepository } =
  await import("../src/modules/orchestration/orchestration.repository.js");
const { providerRepository } =
  await import("../src/modules/provider/provider.repository.js");
const { bookingRepository } =
  await import("../src/modules/booking/booking.repository.js");
const { SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "delivery-id": { type: "string" },
      "customer-id": { type: "string" },
      execute: { type: "boolean", default: false },
      "validate-only": { type: "boolean", default: false },
      "confirm-controlled-orchestration": { type: "string" },
      "request-id": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Controlled Shiprocket first-live orchestration (fixture moh70-chd22).

  npx tsx scripts/shiprocket-controlled-first-live-orchestrate.ts --delivery-id <uuid> [--customer-id <uuid>]

Options:
  --validate-only  Fixture/config checks only; no Shiprocket HTTP or DB writes
  --dry-run (default; omit --execute)  May call live Shiprocket quote; no DB writes
  --execute  Persist OPTION_READY with controlled Shiprocket selection (may call quote HTTP)
  --confirm-controlled-orchestration ${SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE}
  --customer-id  Owner user id (defaults to delivery customer)
  --request-id   Correlation id

Requires: CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID (see verify:controlled-first-live-database-identity),
          SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED=true,
          SHIPROCKET_AWB_COURIER_POLICY=ALLOW_PROVIDER_DEFAULT_ASSIGN,
          delivery matching first-live fixture (CREATED or FAILED).`);
    return;
  }

  const deliveryId = values["delivery-id"]?.trim();
  if (!deliveryId) {
    throw new Error("--delivery-id is required.");
  }

  assertControlledFirstLiveApprovedDatabase();

  const validateOnly = values["validate-only"] === true;
  const dryRun = validateOnly || !values.execute;
  const requestId = values["request-id"]?.trim() || `ctrl-orch-${randomUUID()}`;

  const delivery = await deliveryRepository.findById(deliveryId);
  if (!delivery) {
    throw new Error("Delivery not found.");
  }

  const service = new ShiprocketControlledFirstLiveOrchestrationService(
    deliveryRepository,
    orchestrationRepository,
    providerRepository,
    bookingRepository,
  );

  const result = await service.prepare({
    deliveryId,
    userId: values["customer-id"]?.trim() || delivery.customerId,
    role: "ADMIN",
    requestId,
    dryRun,
    validateOnly,
    confirmControlledOrchestration: values["confirm-controlled-orchestration"],
  });

  console.log(
    JSON.stringify(
      {
        ...result,
        note: validateOnly
          ? "Validate-only; no Shiprocket HTTP and no orchestration rows mutated."
          : dryRun
            ? "Dry-run only; no orchestration rows mutated (may have called Shiprocket quote)."
            : "Controlled orchestration persisted; delivery should be OPTION_READY.",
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
