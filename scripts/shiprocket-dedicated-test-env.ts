#!/usr/bin/env tsx
/**
 * Validates disposable Shiprocket test environment (database approval, pre-pilot deny, NODE_ENV).
 * Loads .env.shiprocket-dedicated-test when present (overrides .env).
 */
/* eslint-disable no-console -- CLI output */
import { parseArgs } from "node:util";
import { loadShiprocketDedicatedTestDotenv } from "./load-shiprocket-dedicated-test-dotenv.js";

const dotenv = loadShiprocketDedicatedTestDotenv();

const { validateDisposableShiprocketTestEnvironment } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test-env.lib.js");
const { SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test.constants.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Validate disposable Shiprocket test environment (no DB connect).

Loads:
  .env
  .env.shiprocket-dedicated-test (optional, overrides)

Requires:
  DATABASE_URL → dedicated Supabase/Postgres (not pre-pilot)
  CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID → must match derived id
  CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS → must include ${SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID}
  NODE_ENV ≠ production

See docs/SHIPROCKET-DEDICATED-TEST-ENVIRONMENT.md`);
    return;
  }

  const check = validateDisposableShiprocketTestEnvironment();

  console.log(
    JSON.stringify(
      {
        ok: check.ok,
        loadedDedicatedEnvFile: dotenv.loadedDedicatedFile,
        dedicatedEnvPath: dotenv.loadedDedicatedFile ? dotenv.dedicatedPath : null,
        nodeEnv: check.nodeEnv,
        database: check.identity
          ? {
              id: check.identity.id,
              kind: check.identity.kind,
              summary: check.identity.summary,
            }
          : null,
        activeCustomerPaymentGateway: check.activeCustomerPaymentGateway,
        forbiddenIncludesPrePilot: check.forbiddenIncludesPrePilot,
        reasons: check.reasons,
      },
      null,
      2,
    ),
  );

  if (!check.ok) {
    process.exit(1);
  }
}

main();
