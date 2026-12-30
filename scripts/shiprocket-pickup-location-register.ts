#!/usr/bin/env tsx
/**
 * List or register the controlled Mohali Sector 70 Shiprocket pickup location.
 * Default: GET list + validate payload only. --execute performs one POST addpickup.
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const { registerMohaliSector70PickupLocation } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-pickup-location-register.lib.js");
const { ProviderConfigResolver } =
  await import("../src/modules/provider/adapters/provider-config-resolver.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      execute: { type: "boolean", default: false },
      "contact-name": { type: "string" },
      "contact-email": { type: "string" },
      "contact-phone": { type: "string" },
      address: { type: "string" },
      "run-id": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Shiprocket pickup registration (Mohali Sector 70).

  npm run verify:shiprocket-pickup-location-register -- [options]

Options:
  --execute            POST addpickup once when nickname is absent (default: GET only)
  --contact-name       Shipper contact name (required for --execute)
  --contact-email      Contact email (defaults to SHIPROCKET_AUTH_EMAIL)
  --contact-phone      10-digit Indian mobile (required for --execute)
  --address            Address line 1 with house/shop/road (default: Shop 1, Sector 70, Mohali)
  --run-id             Evidence folder name

Does not modify .env. Set SHIPROCKET_PICKUP_LOCATION to the reported pickup_location nickname manually.`);
    return;
  }

  const runId = values["run-id"]?.trim() || randomUUID().slice(0, 8);
  const resolver = new ProviderConfigResolver();
  const runtime = await resolver.resolveByCode("SHIPROCKET");

  const result = await registerMohaliSector70PickupLocation({
    ctx: { requestId: `pickup-reg-${runId}`, config: runtime },
    registration: {
      execute: values.execute === true,
      contactName: values["contact-name"],
      contactEmail: values["contact-email"],
      contactPhone: values["contact-phone"],
      addressLine1: values.address,
      requestId: `pickup-reg-${runId}`,
      runId,
    },
  });

  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        created: result.created,
        alreadyExisted: result.alreadyExisted,
        pickupLocation: result.pickupLocation,
        shiprocketLocationId: result.shiprocketLocationId,
        missingFields: result.missingFields,
        blockers: result.blockers,
        listBeforeCount: result.listBeforeCount,
        listAfterCount: result.listAfterCount,
        redactedAddRequest: result.redactedAddRequest,
        redactedAddResponse: result.redactedAddResponse,
        evidenceDirectory: result.evidenceDirectory,
        envHint:
          "Set SHIPROCKET_PICKUP_LOCATION to the exact pickup_location nickname above before booking.",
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
        message: error instanceof Error ? error.message : "Pickup registration failed.",
      },
      null,
      2,
    ),
  );
  process.exit(1);
});
