/**
 * Live read-only Shiprocket hyperlocal quotes for two representative Punjab/Chandigarh routes.
 * No booking, AWB, cancel, or mutating provider HTTP.
 */
import { env } from "../src/config/env.js";
import { SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import { assertShiprocketProductionBaseUrl } from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";
import { buildHyperlocalServiceabilityPath } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.query.js";
import {
  compareScoredEvaluations,
  scoreEligibleEvaluations,
} from "../src/modules/orchestration/orchestration.scoring.js";
import { buildScorableEligibleEvaluations } from "../src/modules/orchestration/orchestration.winner-selection.js";
import {
  buildShiprocketHyperlocalCandidateOutcomes,
  toHyperlocalDiagnosticEligibility,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-diagnostic-eligibility.js";
import type { ProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.types.js";
import type { ServiceabilityRequest } from "../src/modules/provider/contracts/serviceability.js";
import { GoogleGeocodingClient } from "../src/infrastructure/geocoding/google-geocoding.client.js";
import { redactProviderApiJson } from "../src/modules/provider/adapters/provider-api-redaction.js";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const RUN_PREFIX = "shiprocket-two-routes";
const MUTATING_PATH_FRAGMENTS = [
  "/orders/create",
  "/assign/awb",
  "/orders/cancel",
  "/pickup/",
  "/manifest",
] as const;

const PARCEL = {
  packageType: "PARCEL" as const,
  weightKg: 1,
  lengthCm: 10,
  widthCm: 10,
  heightCm: 10,
  quantity: 1,
};

type RouteDef = {
  id: string;
  label: string;
  pickupQuery: string;
  dropQuery: string;
  expectPickup: { cityKeywords: string[]; sectorKeyword: string };
  expectDrop: { cityKeywords: string[]; sectorKeyword: string };
};

const ROUTES: RouteDef[] = [
  {
    id: "chd17-pkl08",
    label: "Chandigarh Sector 17 → Panchkula Sector 8",
    pickupQuery: "Sector 17, Chandigarh, India",
    dropQuery: "Sector 8, Panchkula, Haryana, India",
    expectPickup: { cityKeywords: ["chandigarh"], sectorKeyword: "17" },
    expectDrop: { cityKeywords: ["panchkula"], sectorKeyword: "8" },
  },
  {
    id: "moh70-chd22",
    label: "Mohali Sector 70 → Chandigarh Sector 22",
    pickupQuery: "Sector 70, Mohali, Punjab, India",
    dropQuery: "Sector 22, Chandigarh, India",
    expectPickup: { cityKeywords: ["mohali", "sahibzada"], sectorKeyword: "70" },
    expectDrop: { cityKeywords: ["chandigarh"], sectorKeyword: "22" },
  },
];

type ForwardGeocode = {
  latitude: number;
  longitude: number;
  formattedAddress: string | null;
};

function assertRouteEnvGuards(): void {
  if (env.SHIPROCKET_ENABLED !== true) {
    throw new Error("SHIPROCKET_ENABLED must be true.");
  }
  if (env.SHIPROCKET_BOOKING_ENABLED === true) {
    throw new Error("SHIPROCKET_BOOKING_ENABLED must remain false.");
  }
  assertShiprocketProductionBaseUrl(env.SHIPROCKET_API_BASE_URL);
  if (!env.GOOGLE_GEOCODING_API_KEY) {
    throw new Error("GOOGLE_GEOCODING_API_KEY is required.");
  }
}

function createGuardingFetch(counters: { mutatingBlocked: number }): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      if (MUTATING_PATH_FRAGMENTS.some((f) => url.includes(f))) {
        counters.mutatingBlocked += 1;
        throw new Error(`Blocked mutating Shiprocket request: ${method} ${url}`);
      }
    }
    return fetch(input, init);
  };
}

async function forwardGeocodeAddress(address: string): Promise<ForwardGeocode> {
  const apiKey = env.GOOGLE_GEOCODING_API_KEY!;
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("key", apiKey);
  const response = await fetch(url.toString());
  const data = (await response.json()) as {
    status: string;
    results?: Array<{
      formatted_address?: string;
      geometry?: { location?: { lat: number; lng: number } };
    }>;
  };
  if (data.status !== "OK" || !data.results?.[0]?.geometry?.location) {
    throw new Error(`Forward geocode failed (${data.status})`);
  }
  const loc = data.results[0].geometry!.location!;
  return {
    latitude: loc.lat,
    longitude: loc.lng,
    formattedAddress: data.results[0].formatted_address ?? null,
  };
}

function locationMatchesExpectation(input: {
  formattedAddress: string | null;
  city: string | null;
  expect: { cityKeywords: string[]; sectorKeyword: string };
}): { ok: boolean; reason: string | null } {
  const haystack = [input.formattedAddress ?? "", input.city ?? ""]
    .join(" ")
    .toLowerCase();
  const cityOk = input.expect.cityKeywords.some((k) => haystack.includes(k));
  const sectorOk = haystack.includes(`sector ${input.expect.sectorKeyword}`);
  if (!cityOk) {
    return {
      ok: false,
      reason: `Expected city (${input.expect.cityKeywords.join(" or ")}) not found in geocode result.`,
    };
  }
  if (!sectorOk) {
    return {
      ok: false,
      reason: `Expected sector ${input.expect.sectorKeyword} not found in geocode result.`,
    };
  }
  return { ok: true, reason: null };
}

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

function summarizeCourierOption(
  candidate: {
    quote: {
      available: boolean;
      amount: { amount: number; currency: string } | null;
      estimatedDeliveryMinutes: number | null;
      providerQuoteId: string | null;
    };
    providerMetadata: Record<string, unknown>;
  },
  index: number,
  outcome: ProviderEvaluationOutcome,
): Record<string, unknown> {
  const meta = candidate.providerMetadata;
  const raw = meta.shiprocketHyperlocalRate;
  const rawRecord =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const diagnostic = toHyperlocalDiagnosticEligibility(outcome);
  return {
    index,
    courierName:
      (meta.shiprocketCourierName as string | undefined) ??
      (typeof rawRecord.courier_name === "string" ? rawRecord.courier_name : null),
    courierCompanyId: rawRecord.courier_company_id ?? rawRecord.courier_id ?? null,
    providerQuoteId: candidate.quote.providerQuoteId,
    amountInr: candidate.quote.amount?.amount ?? null,
    currency: candidate.quote.amount?.currency ?? "INR",
    estimatedDeliveryMinutes: candidate.quote.estimatedDeliveryMinutes,
    ...diagnostic,
  };
}

async function main(): Promise<void> {
  const runId = randomUUID().slice(0, 8);
  assertRouteEnvGuards();

  const readOnlyPath = buildHyperlocalServiceabilityPath({
    pickupPostcode: "160017",
    deliveryPostcode: "134109",
    latFrom: 30.74,
    longFrom: 76.78,
    latTo: 30.69,
    longTo: 76.85,
    weightKg: PARCEL.weightKg,
  });
  if (!readOnlyPath.startsWith(SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH)) {
    throw new Error("Serviceability path is not read-only GET contract.");
  }

  const counters = { mutatingBlocked: 0 };
  const geocoding = new GoogleGeocodingClient();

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
  const { ShiprocketHyperlocalServiceabilityService } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.serviceability.js");
  const { ShiprocketProviderAdapter } =
    await import("../src/modules/provider/adapters/shiprocket/shiprocket-provider.adapter.js");

  const resolver = new ProviderConfigResolver();
  const config = await resolver.resolveById(providerId);
  const http = new ProviderHttpClient(createGuardingFetch(counters));
  const auth = new ShiprocketAuthService(http);
  auth.clearCacheForTests();

  const globalAuthCorrelation = `${RUN_PREFIX}-${runId}-auth`;
  await auth.getBearerToken({ config, requestId: globalAuthCorrelation });

  const routeResults: Array<Record<string, unknown>> = [];
  const startedAt = new Date().toISOString();

  for (const route of ROUTES) {
    const routeCorrelation = `${RUN_PREFIX}-${runId}-${route.id}`;
    const auditStart = new Date();
    const routeOutcome: Record<string, unknown> = {
      routeId: route.id,
      label: route.label,
      correlationId: routeCorrelation,
      status: "pending",
      parcel: PARCEL,
    };

    try {
      const pickupForward = await forwardGeocodeAddress(route.pickupQuery);
      const dropForward = await forwardGeocodeAddress(route.dropQuery);

      const pickupReverse = await geocoding.reverseGeocode(
        pickupForward.latitude,
        pickupForward.longitude,
      );
      const dropReverse = await geocoding.reverseGeocode(
        dropForward.latitude,
        dropForward.longitude,
      );

      const pickupGeoCheck = locationMatchesExpectation({
        formattedAddress: pickupForward.formattedAddress,
        city: pickupReverse.city,
        expect: route.expectPickup,
      });
      const dropGeoCheck = locationMatchesExpectation({
        formattedAddress: dropForward.formattedAddress,
        city: dropReverse.city,
        expect: route.expectDrop,
      });

      routeOutcome.geocoding = {
        pickup: {
          query: route.pickupQuery,
          forward: pickupForward,
          reverse: pickupReverse,
          validation: pickupGeoCheck,
        },
        drop: {
          query: route.dropQuery,
          forward: dropForward,
          reverse: dropReverse,
          validation: dropGeoCheck,
        },
      };

      if (!pickupGeoCheck.ok || !dropGeoCheck.ok) {
        routeOutcome.status = "blocked_geocoding_validation";
        routeOutcome.blocker =
          pickupGeoCheck.reason ??
          dropGeoCheck.reason ??
          "Geocoding validation failed.";
        routeResults.push(routeOutcome);
        continue;
      }

      const serviceabilityRequest: ServiceabilityRequest = {
        deliveryId: randomUUID(),
        deliveryReference: `route-test-${route.id}`,
        pickup: {
          addressText: pickupForward.formattedAddress ?? route.pickupQuery,
          contactName: "Route Test Pickup",
          contactPhoneCountryCode: "+91",
          contactPhoneNumber: "9000000011",
          latitude: pickupForward.latitude,
          longitude: pickupForward.longitude,
        },
        drop: {
          addressText: dropForward.formattedAddress ?? route.dropQuery,
          contactName: "Route Test Drop",
          contactPhoneCountryCode: "+91",
          contactPhoneNumber: "9000000012",
          latitude: dropForward.latitude,
          longitude: dropForward.longitude,
        },
        package: PARCEL,
        schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
        requirements: [],
        specialInstructions: null,
      };

      const ctx = { requestId: routeCorrelation, config };
      const hyperlocal = new ShiprocketHyperlocalServiceabilityService(http, auth);
      const hyperlocalResult = await hyperlocal.fetchRates(serviceabilityRequest, ctx);

      const adapter = new ShiprocketProviderAdapter(hyperlocal, auth);
      const probe = await adapter.probeQuote(
        {
          pickup: serviceabilityRequest.pickup,
          drop: serviceabilityRequest.drop,
          package: serviceabilityRequest.package,
          schedule: serviceabilityRequest.schedule,
          requirements: serviceabilityRequest.requirements,
          specialInstructions: serviceabilityRequest.specialInstructions,
        },
        ctx,
      );

      const evaluationOutcomes = buildShiprocketHyperlocalCandidateOutcomes({
        providerId,
        serviceability: hyperlocalResult.serviceability,
        availability: hyperlocalResult.availability,
        candidates: hyperlocalResult.candidates,
        warnings: hyperlocalResult.warnings,
      });

      const options = hyperlocalResult.candidates.map((c, i) =>
        summarizeCourierOption(c, i, evaluationOutcomes[i]!),
      );

      const priced = hyperlocalResult.candidates.filter(
        (c) => c.quote.available && c.quote.amount?.amount != null,
      );
      const cheapest =
        priced.length === 0
          ? null
          : priced.reduce((min, c) =>
              c.quote.amount!.amount < min.quote.amount!.amount ? c : min,
            );

      const routeBookable = evaluationOutcomes.some((o) => o.status === "ELIGIBLE");
      const quoteSuccessful =
        hyperlocalResult.serviceability.serviceable &&
        priced.length > 0 &&
        probe.quote.available;

      const scorable = buildScorableEligibleEvaluations(
        evaluationOutcomes,
        () => 1,
      ).map((row) => ({
        ...row,
        evaluationId: `${route.id}-${row.outcomeIndex}`,
      }));
      const scored = scoreEligibleEvaluations(scorable).sort(compareScoredEvaluations);
      const dootWinner = scored[0] ?? null;

      const routeExclusionReasons = [
        ...new Set(
          evaluationOutcomes.flatMap((o) =>
            o.status !== "ELIGIBLE" ? o.exclusionReasons : [],
          ),
        ),
      ];

      const auditRows = await prisma.providerApiCall.findMany({
        where: {
          providerCode: "SHIPROCKET",
          createdAt: { gte: auditStart },
          OR: [
            { correlationId: routeCorrelation },
            { correlationId: { startsWith: routeCorrelation } },
          ],
        },
        orderBy: { createdAt: "asc" },
      });

      const serviceabilityAudits = auditRows.filter((r) =>
        r.endpointPath.includes(SHIPROCKET_HYPERLOCAL_SERVICEABILITY_PATH),
      );

      routeOutcome.status = quoteSuccessful
        ? routeBookable
          ? "ok_bookable"
          : "quoted_not_bookable"
        : "not_serviceable_or_no_quote";
      routeOutcome.shiprocketPostcodesUsed = {
        pickup: hyperlocalResult.pickupPostcode,
        delivery: hyperlocalResult.deliveryPostcode,
        pickupCity: hyperlocalResult.pickupCity,
        deliveryCity: hyperlocalResult.deliveryCity,
      };
      routeOutcome.serviceability = {
        serviceable: hyperlocalResult.serviceability.serviceable,
        reason: hyperlocalResult.serviceability.reason,
        candidateCount: hyperlocalResult.candidates.length,
      };
      routeOutcome.probeQuote = {
        serviceable: probe.serviceability.serviceable,
        available: probe.quote.available,
        amountInr: probe.quote.amount?.amount ?? null,
        currency: probe.quote.amount?.currency ?? "INR",
        estimatedDeliveryMinutes: probe.quote.estimatedDeliveryMinutes,
      };
      routeOutcome.courierOptions = options;
      routeOutcome.cheapestEligible = cheapest
        ? {
            courierName:
              (cheapest.providerMetadata.shiprocketCourierName as string | undefined) ??
              null,
            amountInr: cheapest.quote.amount?.amount ?? null,
            estimatedDeliveryMinutes: cheapest.quote.estimatedDeliveryMinutes,
            providerQuoteId: cheapest.quote.providerQuoteId,
          }
        : null;
      routeOutcome.dootOrchestration = {
        quoteSuccessful,
        bookable: routeBookable,
        /** @deprecated Use `bookable` — retained for diff visibility; matches production ELIGIBLE gate. */
        eligible: routeBookable,
        exclusionReasons: routeExclusionReasons,
        outcomes: evaluationOutcomes.map((outcome, index) => ({
          index,
          ...toHyperlocalDiagnosticEligibility(outcome),
        })),
        winner: dootWinner
          ? {
              evaluationId: dootWinner.evaluationId,
              score: dootWinner.score,
              amountInr: dootWinner.quote.amount?.amount ?? null,
              estimatedDeliveryMinutes: dootWinner.estimatedDeliveryMinutes,
              scoreBreakdown: dootWinner.scoreBreakdown,
            }
          : null,
      };
      routeOutcome.providerApiCallIds = auditRows.map((r) => ({
        id: r.id,
        operation: r.operation,
        httpMethod: r.httpMethod,
        httpStatus: r.httpStatus,
        success: r.success,
        endpointPath: r.endpointPath.split("?")[0],
      }));
      routeOutcome.sanitizedProviderResponses = serviceabilityAudits.map((r) => ({
        auditId: r.id,
        httpStatus: r.httpStatus,
        responsePayload: redactProviderApiJson(r.responsePayload),
      }));
    } catch (error) {
      routeOutcome.status = "error";
      routeOutcome.error =
        error instanceof Error ? error.message.slice(0, 500) : "unknown_error";
    }

    routeResults.push(routeOutcome);
  }

  const authAudit = await prisma.providerApiCall.findMany({
    where: {
      providerCode: "SHIPROCKET",
      correlationId: globalAuthCorrelation,
    },
    select: { id: true, operation: true, httpStatus: true },
  });

  await prisma.$disconnect();
  await disconnectDatabase();

  const output = {
    runId,
    startedAt,
    bookingEnabled: env.SHIPROCKET_BOOKING_ENABLED,
    parcelAssumptions: {
      ...PARCEL,
      note: "1 kg PARCEL; 10×10×10 cm; qty 1; COD 0 on serviceability GET.",
    },
    mutatingBlocked: counters.mutatingBlocked,
    authAuditIds: authAudit,
    routes: routeResults,
  };

  const outPath = path.join(
    process.cwd(),
    "docs",
    "SHIPROCKET-LIVE-ROUTE-COMPARISON-RUN.json",
  );
  await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
