/**
 * Shiprocket LIVE Stage 1 preflight — read-only provider verification.
 * No orders, AWB, cancel, pickup, or mutating Shiprocket HTTP.
 */
import { env } from "../src/config/env.js";
import { SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import {
  assertShiprocketProductionBaseUrl,
  SHIPROCKET_LIVE_PRODUCTION_HOST,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";
import { buildHyperlocalServiceabilityPath } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.query.js";
import {
  compareScoredEvaluations,
  scoreEligibleEvaluations,
} from "../src/modules/orchestration/orchestration.scoring.js";
import type { ScorableEvaluation } from "../src/modules/orchestration/orchestration.scoring.js";
import { randomUUID } from "node:crypto";

const MUTATING_PATH_FRAGMENTS = [
  "/orders/create",
  "/assign/awb",
  "/orders/cancel",
  "/pickup/",
  "/manifest",
] as const;

const STAGE1_CORRELATION_PREFIX = "shiprocket-stage1-preflight";

type HttpLedger = { method: string; path: string; status?: number };

function assertStage1EnvGuards(): void {
  if (env.SHIPROCKET_ENABLED !== true) {
    throw new Error("SHIPROCKET_ENABLED must be true.");
  }
  if (env.SHIPROCKET_BOOKING_ENABLED === true) {
    throw new Error("SHIPROCKET_BOOKING_ENABLED must remain false for Stage 1.");
  }
  assertShiprocketProductionBaseUrl(env.SHIPROCKET_API_BASE_URL);
}

function assertReadOnlyServiceabilityPath(): void {
  const sample = buildHyperlocalServiceabilityPath({
    pickupPostcode: "110001",
    deliveryPostcode: "110020",
    latFrom: 28.6139,
    longFrom: 77.209,
    latTo: 28.5355,
    longTo: 77.391,
    weightKg: 0.5,
  });
  if (!sample.startsWith(SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH)) {
    throw new Error("Unexpected serviceability path construction.");
  }
}

function createGuardingFetch(
  ledger: HttpLedger[],
  counters: { mutatingBlocked: number },
): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let path = url;
    try {
      path = new URL(url).pathname;
    } catch {
      /* keep full url */
    }
    if (method !== "GET" && method !== "HEAD") {
      if (MUTATING_PATH_FRAGMENTS.some((f) => url.includes(f))) {
        counters.mutatingBlocked += 1;
        throw new Error(
          `Stage 1 blocked mutating Shiprocket request: ${method} ${path}`,
        );
      }
    }
    const response = await fetch(input, init);
    ledger.push({ method, path, status: response.status });
    return response;
  };
}

/** Verified route: Connaught Place (110001) → Noida sector area (110020); same as runtime-verify script. */
const STAGE1_SERVICEABILITY_REQUEST = {
  deliveryId: "00000000-0000-0000-0000-00stage10001",
  deliveryReference: "stage1-preflight-delhi-noida",
  pickup: {
    addressText: "Connaught Place, New Delhi 110001",
    contactName: "Stage1 Pickup",
    contactPhoneCountryCode: "+91",
    contactPhoneNumber: "9000000001",
    latitude: 28.6139,
    longitude: 77.209,
  },
  drop: {
    addressText: "Noida Sector 18 vicinity, 110020",
    contactName: "Stage1 Drop",
    contactPhoneCountryCode: "+91",
    contactPhoneNumber: "9000000002",
    latitude: 28.5355,
    longitude: 77.391,
  },
  package: {
    packageType: "PARCEL" as const,
    weightKg: 0.5,
    lengthCm: 10,
    widthCm: 10,
    heightCm: 10,
    quantity: 1,
  },
  schedule: { mode: "ASAP" as const, timezone: "Asia/Kolkata" },
  requirements: [] as string[],
  specialInstructions: null as string | null,
};

async function ensureShiprocketProvider(
  prisma: import("@prisma/client").PrismaClient,
): Promise<string> {
  const existing = await prisma.provider.findUnique({ where: { code: "SHIPROCKET" } });
  if (existing) {
    return existing.id;
  }
  const created = await prisma.provider.create({
    data: {
      code: "SHIPROCKET",
      name: "Shiprocket",
      environment: "LIVE",
      enabled: true,
      orchestrationEnabled: true,
      status: "ACTIVE",
      integrationStatus: "CONFIGURED",
      settings: { create: {} },
      capabilities: {
        create: [{ capability: "SERVICEABILITY" }, { capability: "PRICING" }],
      },
    },
  });
  return created.id;
}

function containsForbiddenSecret(value: unknown): string[] {
  const hits: string[] = [];
  const text = JSON.stringify(value).toLowerCase();
  if (text.includes("bearer ")) hits.push("bearer");
  if (text.includes("authorization")) hits.push("authorization");
  if (text.includes("password")) hits.push("password");
  if (text.includes("shiprocket_auth_password")) hits.push("env_password_key");
  if (/\b\d{10}\b/.test(text.replace(/\*/g, ""))) {
    const masked = text.includes("******") || text.includes("***");
    if (!masked) hits.push("unmasked_phone_candidate");
  }
  return hits;
}

async function main(): Promise<void> {
  const runId = randomUUID().slice(0, 8);
  const requestId = `${STAGE1_CORRELATION_PREFIX}-${runId}`;
  const startedAt = new Date().toISOString();

  assertStage1EnvGuards();
  assertReadOnlyServiceabilityPath();

  const ledger: HttpLedger[] = [];
  const counters = { mutatingBlocked: 0 };
  const guardingFetch = createGuardingFetch(ledger, counters);

  const { PrismaClient } = await import("@prisma/client");
  const { disconnectDatabase } = await import("../src/config/database.js");
  await disconnectDatabase();
  const prisma = new PrismaClient();

  const providerId = await ensureShiprocketProvider(prisma);
  const { ProviderConfigResolver } =
    await import("../src/modules/provider/adapters/provider-config-resolver.js");
  const { ShiprocketAuthService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-auth.service.js");
  const { ProviderHttpClient } =
    await import("../src/modules/provider/adapters/provider-http-client.js");
  const { ShiprocketAccountService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-account.service.js");
  const { ShiprocketHyperlocalServiceabilityService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.serviceability.js");
  const { ShiprocketProviderAdapter } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-provider.adapter.js");

  const resolver = new ProviderConfigResolver();
  const config = await resolver.resolveById(providerId);
  const http = new ProviderHttpClient(guardingFetch);
  const auth = new ShiprocketAuthService(http);
  auth.clearCacheForTests();

  const ctx = { requestId, config };

  const auditRunStart = new Date();
  await auth.getBearerToken({ config, requestId: `${requestId}-auth` });
  const tokenRow = await prisma.providerAuthToken.findUnique({ where: { providerId } });

  const account = new ShiprocketAccountService(http, auth);
  const walletBefore = await account.getWalletBalance(ctx);
  const walletBeforeAt = new Date().toISOString();

  const hyperlocal = new ShiprocketHyperlocalServiceabilityService(http, auth);
  const hyperlocalResult = await hyperlocal.fetchRates(
    STAGE1_SERVICEABILITY_REQUEST,
    ctx,
  );

  const adapter = new ShiprocketProviderAdapter(hyperlocal, auth);
  const probe = await adapter.probeQuote(
    {
      pickup: STAGE1_SERVICEABILITY_REQUEST.pickup,
      drop: STAGE1_SERVICEABILITY_REQUEST.drop,
      package: STAGE1_SERVICEABILITY_REQUEST.package,
      schedule: STAGE1_SERVICEABILITY_REQUEST.schedule,
      requirements: STAGE1_SERVICEABILITY_REQUEST.requirements,
      specialInstructions: STAGE1_SERVICEABILITY_REQUEST.specialInstructions,
    },
    ctx,
  );

  const scorable: ScorableEvaluation[] = hyperlocalResult.candidates.map(
    (c, index) => ({
      evaluationId: `stage1-${index}`,
      outcomeIndex: index,
      providerId,
      providerCode: "SHIPROCKET",
      providerPriority: 1,
      quote: c.quote,
      availability: hyperlocalResult.availability,
      estimatedDeliveryAt: null,
      estimatedDeliveryMinutes: c.quote.estimatedDeliveryMinutes,
    }),
  );

  const scored = scoreEligibleEvaluations(scorable).sort(compareScoredEvaluations);
  const winner = scored[0] ?? null;

  const walletAfter = await account.getWalletBalance({
    ...ctx,
    requestId: `${requestId}-wallet-after`,
  });
  const walletAfterAt = new Date().toISOString();

  const auditRows = await prisma.providerApiCall.findMany({
    where: {
      providerCode: "SHIPROCKET",
      createdAt: { gte: auditRunStart },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      operation: true,
      httpMethod: true,
      endpointPath: true,
      httpStatus: true,
      outcome: true,
      success: true,
      durationMs: true,
      correlationId: true,
      createdAt: true,
      requestPayload: true,
      responsePayload: true,
    },
  });

  const redactionIssues: Array<{ id: string; issues: string[] }> = [];
  for (const row of auditRows) {
    const issues = [
      ...containsForbiddenSecret(row.requestPayload),
      ...containsForbiddenSecret(row.responsePayload),
    ];
    if (issues.length > 0) {
      redactionIssues.push({ id: row.id, issues: [...new Set(issues)] });
    }
  }

  await prisma.$disconnect();
  await disconnectDatabase();

  const summary = {
    stage: 1,
    runId,
    requestId,
    startedAt,
    host: SHIPROCKET_LIVE_PRODUCTION_HOST,
    bookingEnabled: env.SHIPROCKET_BOOKING_ENABLED,
    shiprocketEnabled: env.SHIPROCKET_ENABLED,
    readOnlyGuards: {
      mutatingRequestsBlocked: counters.mutatingBlocked,
      serviceabilityPath: SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH,
      httpMethod: "GET",
    },
    auth: {
      tokenRowPresent: Boolean(tokenRow),
      tokenEncrypted: Boolean(
        tokenRow?.tokenCiphertext && tokenRow.tokenIv && tokenRow.tokenAuthTag,
      ),
      expiresAt: tokenRow?.expiresAt?.toISOString() ?? null,
    },
    wallet: {
      before: {
        at: walletBeforeAt,
        currency: walletBefore.currency,
        balanceAmount: walletBefore.balanceAmount,
      },
      after: {
        at: walletAfterAt,
        currency: walletAfter.currency,
        balanceAmount: walletAfter.balanceAmount,
      },
      delta:
        walletBefore.balanceAmount != null && walletAfter.balanceAmount != null
          ? walletAfter.balanceAmount - walletBefore.balanceAmount
          : null,
    },
    serviceability: {
      pickupPostcode: hyperlocalResult.pickupPostcode,
      deliveryPostcode: hyperlocalResult.deliveryPostcode,
      serviceable: hyperlocalResult.serviceability.serviceable,
      candidateCount: hyperlocalResult.candidates.length,
    },
    probeQuote: {
      serviceable: probe.serviceability.serviceable,
      quoteAvailable: probe.quote.available,
      amountInr: probe.quote.amount?.amount ?? null,
      estimatedDeliveryMinutes: probe.quote.estimatedDeliveryMinutes,
    },
    orchestration: {
      scoredCount: scored.length,
      winner: winner
        ? {
            evaluationId: winner.evaluationId,
            score: winner.score,
            amountInr: winner.quote.amount?.amount ?? null,
            estimatedDeliveryMinutes: winner.estimatedDeliveryMinutes,
          }
        : null,
    },
    httpLedger: ledger.map((e) => ({
      method: e.method,
      path: e.path,
      status: e.status,
    })),
    providerApiCalls: auditRows.map((r) => ({
      id: r.id,
      operation: r.operation,
      httpMethod: r.httpMethod,
      endpointPath: r.endpointPath,
      httpStatus: r.httpStatus,
      outcome: r.outcome,
      success: r.success,
      durationMs: r.durationMs,
      correlationId: r.correlationId,
      createdAt: r.createdAt.toISOString(),
    })),
    redactionIssues,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
