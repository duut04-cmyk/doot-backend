#!/usr/bin/env tsx
/**
 * Validate-only preparation for a single controlled first-live Shiprocket order attempt.
 * No Shiprocket order/AWB/cancel HTTP. No DB mutations.
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const { assertControlledFirstLiveApprovedDatabase } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");

const { prepareControlledFirstLiveOrderAttempt } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-order-prep.lib.js");
const { orchestrationRepository } =
  await import("../src/modules/orchestration/orchestration.repository.js");
const { paymentRepository } =
  await import("../src/modules/payment/payment.repository.js");
const { providerRepository } =
  await import("../src/modules/provider/provider.repository.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "delivery-id": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Controlled first-live order prep (validate-only; no Shiprocket mutations).

  npm run verify:shiprocket-controlled-first-live-order-prep -- --delivery-id <uuid>

Builds redacted adhoc order + AWB assign body previews from delivery rows and orchestration metadata.`);
    return;
  }

  const deliveryId = values["delivery-id"]?.trim();
  if (!deliveryId) {
    throw new Error("--delivery-id is required.");
  }

  assertControlledFirstLiveApprovedDatabase();

  const result = await prepareControlledFirstLiveOrderAttempt({
    deliveryId,
    orchestrationRepo: orchestrationRepository,
    paymentRepo: paymentRepository,
    providerRepo: providerRepository,
  });

  console.log(
    JSON.stringify(
      {
        ...result,
        verdict: result.ok ? "READY_FOR_SINGLE_LIVE_ORDER_ATTEMPT" : "BLOCKED",
        eventualBookCommand: result.deliveryReference
          ? [
              "npm run verify:shiprocket-live-lifecycle -- \\",
              "  --execute \\",
              "  --confirm-live-host I_UNDERSTAND_LIVE_PRODUCTION \\",
              "  --confirm-first-live-book I_UNDERSTAND_FIRST_LIVE_BOOK \\",
              "  --skip-cancellation \\",
              `  --delivery-id '${result.deliveryId}' \\`,
              `  --delivery-reference '${result.deliveryReference}'`,
            ].join("\n")
          : null,
      },
      null,
      2,
    ),
  );

  process.exit(result.ok ? 0 : 1);
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        message: error instanceof Error ? error.message : "Prep failed.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
