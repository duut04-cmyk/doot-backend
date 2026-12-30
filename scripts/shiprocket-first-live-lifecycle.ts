#!/usr/bin/env tsx
/**
 * First Shiprocket live lifecycle runner — default stage is read-only preflight.
 * Stage 2 mutations require explicit flags and are prohibited in Stage 1 workflows.
 */
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { execSync } from "node:child_process";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const MUTATING_PATH_FRAGMENTS = [
  "/orders/create",
  "/assign/awb",
  "/orders/cancel",
  "/pickup/",
  "/manifest",
] as const;

function createGuardingFetch(): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      if (MUTATING_PATH_FRAGMENTS.some((f) => url.includes(f))) {
        throw new Error(`Blocked mutating Shiprocket request: ${method} ${url}`);
      }
    }
    return fetch(input, init);
  };
}

function readGitMeta(): { branch: string | null; head: string | null } {
  try {
    return {
      branch:
        execSync("git branch --show-current", { encoding: "utf8" }).trim() || null,
      head: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim() || null,
    };
  } catch {
    return { branch: null, head: null };
  }
}

async function runPreflight(runId: string): Promise<void> {
  const {
    assertFirstLivePreflightEnvironment,
    buildFirstLivePreflightConfigReport,
    buildFirstLiveQuoteDiagnostics,
    buildMoh70Chd22ServiceabilityRequest,
  } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-first-live-preflight.lib.js");
  const { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js");
  const { ProviderHttpClient } =
    await import("../src/modules/provider/adapters/provider-http-client.js");
  const { ShiprocketAuthService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-auth.service.js");
  const { ShiprocketHyperlocalServiceabilityService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.serviceability.js");
  const { ProviderConfigResolver } =
    await import("../src/modules/provider/adapters/provider-config-resolver.js");
  const { ShiprocketAccountService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-account.service.js");
  const { writeFirstLiveEvidenceReports } =
    await import("./lib/shiprocket-first-live-evidence.js");

  assertFirstLivePreflightEnvironment();

  const startedAt = new Date().toISOString();
  const correlationPrefix = `first-live-${runId}`;
  const configReport = buildFirstLivePreflightConfigReport();

  const resolver = new ProviderConfigResolver();
  const runtime = await resolver.resolveByCode("SHIPROCKET");
  const http = new ProviderHttpClient(createGuardingFetch());
  const auth = new ShiprocketAuthService(http);
  const hyperlocal = new ShiprocketHyperlocalServiceabilityService(http, auth);
  const account = new ShiprocketAccountService(http, auth);

  const ctx = { requestId: `${correlationPrefix}-preflight`, config: runtime };
  await auth.getBearerToken(ctx);
  const wallet = await account.getWalletBalance(ctx);

  const serviceabilityRequest = buildMoh70Chd22ServiceabilityRequest(
    `first-live-preflight-${runId}`,
  );
  const hyperlocalResult = await hyperlocal.fetchRates(serviceabilityRequest, ctx);
  const diagnostics = buildFirstLiveQuoteDiagnostics({
    providerId: runtime.providerId,
    hyperlocalResult,
  });

  const warnings = [
    ...diagnostics.controlledDecision.warnings,
    "Historical route comparison quotes are indicative only; this preflight used a fresh serviceability response.",
  ];
  if (configReport.shiprocketBookingEnabled) {
    warnings.push(
      "SHIPROCKET_BOOKING_ENABLED is true — not expected for Stage 1 preflight.",
    );
  }

  const { disconnectDatabase, getPrismaClient } =
    await import("../src/config/database.js");
  const prisma = getPrismaClient();

  const { directory } = await writeFirstLiveEvidenceReports({
    runId,
    startedAt,
    git: readGitMeta(),
    correlationPrefix,
    prisma,
    preflight: {
      config: configReport,
      fixture: SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22,
      wallet: {
        balanceAmount: wallet.balanceAmount,
        currency: wallet.currency,
      },
      diagnostics,
    },
    stages: [{ stage: "preflight", at: startedAt, detail: { ok: true } }],
    warnings,
    errors: diagnostics.prerequisites,
  });

  await disconnectDatabase();

  console.log(
    JSON.stringify(
      {
        runId,
        stage: "preflight",
        evidenceDirectory: directory,
        config: configReport,
        quote: diagnostics.quote,
        productionEligibility: {
          status: diagnostics.productionOutcome.status,
          exclusionReasons: diagnostics.productionOutcome.exclusionReasons,
        },
        controlledDecision: diagnostics.controlledDecision,
        prerequisites: diagnostics.prerequisites,
        walletBalanceInr: wallet.balanceAmount,
      },
      null,
      2,
    ),
  );
}

async function runReadOnlyStageGate(
  stage: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  console.log(
    JSON.stringify(
      {
        stage,
        mode: "read_only_gate",
        message:
          "Stage 1 does not execute live mutations. Configure delivery, payment, confirmations and SHIPROCKET_BOOKING_ENABLED for an explicitly approved Stage 2 run.",
        ...extra,
      },
      null,
      2,
    ),
  );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      stage: { type: "string", default: "preflight" },
      "run-id": { type: "string" },
      "delivery-id": { type: "string" },
      "delivery-reference": { type: "string" },
      execute: { type: "boolean", default: false },
      "confirm-book": { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    console.log(`Shiprocket first live lifecycle (default: read-only preflight).

Stages: preflight | book | inspect | track | reconcile | cancel

  npx tsx scripts/shiprocket-first-live-lifecycle.ts --stage preflight

Book/cancel stages are gated and do not mutate in Stage 1.`);
    return;
  }

  if (values.execute) {
    throw new Error(
      "--execute is not permitted from shiprocket-first-live-lifecycle.ts. Use verify:shiprocket-live-lifecycle after explicit approval.",
    );
  }

  const runId = values["run-id"]?.trim() || randomUUID().slice(0, 8);
  const stage = (values.stage ?? "preflight").toLowerCase();

  switch (stage) {
    case "preflight":
      await runPreflight(runId);
      return;
    case "book":
      await runReadOnlyStageGate("book", {
        requires: [
          "SHIPROCKET_BOOKING_ENABLED=true",
          "SHIPROCKET_PICKUP_LOCATION",
          "--confirm-live-host I_UNDERSTAND_LIVE_PRODUCTION",
          `--confirm-book I_UNDERSTAND_FIRST_LIVE_BOOK`,
          "PAID delivery in OPTION_READY",
          "Fresh quote and policy evaluation",
        ],
      });
      return;
    case "inspect":
    case "track":
    case "reconcile":
      await runReadOnlyStageGate(stage, {
        deliveryId: values["delivery-id"] ?? null,
      });
      return;
    case "cancel":
      await runReadOnlyStageGate("cancel", {
        requires: [
          "Separate --confirm-cancel I_UNDERSTAND_CANCEL_ONCE",
          "Cancellation must be final mutating operation",
        ],
      });
      return;
    default:
      throw new Error(`Unknown stage: ${stage}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
