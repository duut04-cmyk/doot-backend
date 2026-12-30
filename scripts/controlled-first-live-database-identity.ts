#!/usr/bin/env tsx
/**
 * Prints the derived controlled first-live database id from DATABASE_URL.
 * Does not connect to the database or call external services.
 */
/* eslint-disable no-console -- CLI output */
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const {
  assertControlledFirstLiveApprovedDatabase,
  deriveControlledFirstLiveDatabaseIdentity,
} =
  await import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js");
const { env } = await import("../src/config/env.js");

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      help: { type: "boolean", short: "h", default: false },
      assert: {
        type: "boolean",
        default: false,
        description: "Run assertControlledFirstLiveApprovedDatabase (no DB connect).",
      },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Print derived CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID from DATABASE_URL (no DB connect).

  npx tsx scripts/controlled-first-live-database-identity.ts

Set CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID in the environment to the printed "id" value before controlled first-live CLIs.`);
    return;
  }

  if (!env.DATABASE_URL?.trim()) {
    console.error(
      JSON.stringify({ ok: false, error: "DATABASE_URL is not set." }, null, 2),
    );
    process.exit(1);
  }

  try {
    const identity = deriveControlledFirstLiveDatabaseIdentity(env.DATABASE_URL);
    if (values.assert) {
      assertControlledFirstLiveApprovedDatabase();
      console.log(
        JSON.stringify(
          {
            ok: true,
            assertOnly: true,
            id: identity.id,
            kind: identity.kind,
            summary: identity.summary,
          },
          null,
          2,
        ),
      );
      return;
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          id: identity.id,
          kind: identity.kind,
          summary: identity.summary,
          instruction:
            "Set CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID to exactly the id value above for controlled first-live commands.",
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Failed to derive database identity.",
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }
}

main();
