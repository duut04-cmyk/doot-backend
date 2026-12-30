#!/usr/bin/env tsx
/**
 * Validate-only cleanup gate before resetting a disposable Shiprocket test database.
 */
/* eslint-disable no-console -- CLI output */
import { PrismaClient } from "@prisma/client";
import { parseArgs } from "node:util";
import { loadShiprocketDedicatedTestDotenv } from "./load-shiprocket-dedicated-test-dotenv.js";

loadShiprocketDedicatedTestDotenv();

const { assertDisposableShiprocketTestDatabase } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");
const { assessShiprocketDedicatedTestCleanup } =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test-cleanup.lib.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "delivery-id": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Assess whether DB reset/cleanup is safe for disposable Shiprocket tests (read-only).

  npm run verify:shiprocket-dedicated-test-cleanup -- --delivery-id <uuid>

Does not delete rows or call Shiprocket. Cancel orders at provider first.`);
    return;
  }

  assertDisposableShiprocketTestDatabase();

  const prisma = new PrismaClient();
  try {
    const report = await assessShiprocketDedicatedTestCleanup(prisma, {
      deliveryId: values["delivery-id"],
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
      process.exit(1);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main();
