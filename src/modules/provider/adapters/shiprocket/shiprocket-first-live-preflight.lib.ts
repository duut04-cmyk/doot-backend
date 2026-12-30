import { env } from "../../../../config/env.js";
import type { ServiceabilityRequest } from "../../contracts/serviceability.js";
import { buildProviderEvaluationOutcome } from "../../../orchestration/orchestration.build-provider-evaluation-outcome.js";
import { buildShiprocketHyperlocalCandidateOutcomes } from "./shiprocket-hyperlocal-diagnostic-eligibility.js";
import { evaluateControlledTestEligibility } from "./shiprocket-controlled-test-eligibility.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "./shiprocket-first-live-fixture.js";
import {
  assertShiprocketProductionBaseUrl,
  SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
} from "./shiprocket-live-lifecycle.guards.js";
import { getShiprocketAwbCourierPolicy } from "./shiprocket-awb-courier-policy.js";
import type { ShiprocketWalletBalance } from "./shiprocket-account.service.js";
import { shiprocketPhase1CancellationPolicy } from "./shiprocket.constants.js";
import { assertControlledFirstLiveApprovedDatabase } from "./shiprocket-controlled-first-live-database-guard.js";

export { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE };

export type FirstLivePreflightConfigReport = {
  nodeEnv: string;
  shiprocketEnabled: boolean;
  shiprocketBookingEnabled: boolean;
  shiprocketWebhookEnabled: boolean;
  operationalPollingEnabled: boolean;
  pickupLocationConfigured: boolean;
  pickupLocationLength: number | null;
  awbCourierPolicy: ReturnType<typeof getShiprocketAwbCourierPolicy>;
  authEmailConfigured: boolean;
  authPasswordConfigured: boolean;
  webhookTokenConfigured: boolean;
  googleGeocodingConfigured: boolean;
  apiBaseUrlHost: string | null;
};

export function buildFirstLivePreflightConfigReport(): FirstLivePreflightConfigReport {
  let apiBaseUrlHost: string | null;
  try {
    apiBaseUrlHost = new URL(env.SHIPROCKET_API_BASE_URL).hostname;
  } catch {
    apiBaseUrlHost = null;
  }
  const pickup = env.SHIPROCKET_PICKUP_LOCATION?.trim();
  return {
    nodeEnv: env.NODE_ENV,
    shiprocketEnabled: env.SHIPROCKET_ENABLED === true,
    shiprocketBookingEnabled: env.SHIPROCKET_BOOKING_ENABLED === true,
    shiprocketWebhookEnabled: env.SHIPROCKET_WEBHOOK_ENABLED === true,
    operationalPollingEnabled: false,
    pickupLocationConfigured: Boolean(pickup),
    pickupLocationLength: pickup ? pickup.length : null,
    awbCourierPolicy: getShiprocketAwbCourierPolicy(),
    authEmailConfigured: Boolean(env.SHIPROCKET_AUTH_EMAIL),
    authPasswordConfigured: Boolean(env.SHIPROCKET_AUTH_PASSWORD),
    webhookTokenConfigured: Boolean(
      env.SHIPROCKET_WEBHOOK_TOKEN || env.SHIPROCKET_WEBHOOK_API_KEY,
    ),
    googleGeocodingConfigured: Boolean(env.GOOGLE_GEOCODING_API_KEY),
    apiBaseUrlHost,
  };
}

export function buildMoh70Chd22ServiceabilityRequest(
  deliveryReference: string,
): ServiceabilityRequest {
  const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
  return {
    deliveryId: deliveryReference,
    deliveryReference,
    pickup: {
      addressText: route.pickup.addressText,
      contactName: "First Live Test Pickup",
      contactPhoneCountryCode: "+91",
      contactPhoneNumber: "9000000011",
      latitude: route.pickup.latitude,
      longitude: route.pickup.longitude,
    },
    drop: {
      addressText: route.drop.addressText,
      contactName: "First Live Test Drop",
      contactPhoneCountryCode: "+91",
      contactPhoneNumber: "9000000012",
      latitude: route.drop.latitude,
      longitude: route.drop.longitude,
    },
    package: {
      packageType: "OTHER",
      weightKg: route.parcel.weightKg,
      lengthCm: route.parcel.lengthCm,
      widthCm: route.parcel.widthCm,
      heightCm: route.parcel.heightCm,
      quantity: route.parcel.quantity,
      description: "First live test parcel",
    },
    schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
    requirements: [],
    specialInstructions: null,
  };
}

export type FirstLiveQuoteDiagnostics = {
  routeId: string;
  shiprocketPostcodesUsed: {
    pickup: string | null;
    delivery: string | null;
  };
  quote: {
    available: boolean;
    amountInr: number | null;
    estimatedDeliveryMinutes: number | null;
    providerQuoteId: string | null;
    courierName: string | null;
  };
  productionOutcome: ReturnType<typeof buildProviderEvaluationOutcome>;
  controlledDecision: ReturnType<typeof evaluateControlledTestEligibility>;
  prerequisites: string[];
};

export function assertFirstLivePreflightEnvironment(): void {
  assertControlledFirstLiveApprovedDatabase();
  if (env.SHIPROCKET_ENABLED !== true) {
    throw new Error("SHIPROCKET_ENABLED must be true.");
  }
  if (env.SHIPROCKET_BOOKING_ENABLED === true) {
    throw new Error(
      "SHIPROCKET_BOOKING_ENABLED must remain false for Stage 1 preflight-only runs.",
    );
  }
  assertShiprocketProductionBaseUrl(env.SHIPROCKET_API_BASE_URL);
  if (!env.GOOGLE_GEOCODING_API_KEY) {
    throw new Error("GOOGLE_GEOCODING_API_KEY is required for geocoded postcodes.");
  }
}

export function buildFirstLiveQuoteDiagnostics(input: {
  providerId: string;
  hyperlocalResult: Awaited<
    ReturnType<
      import("./shiprocket-hyperlocal.serviceability.js").ShiprocketHyperlocalServiceabilityService["fetchRates"]
    >
  >;
}): FirstLiveQuoteDiagnostics {
  const outcomes = buildShiprocketHyperlocalCandidateOutcomes({
    providerId: input.providerId,
    serviceability: input.hyperlocalResult.serviceability,
    availability: input.hyperlocalResult.availability,
    candidates: input.hyperlocalResult.candidates,
    warnings: input.hyperlocalResult.warnings,
  });
  const primary = outcomes[0];
  const candidate = input.hyperlocalResult.candidates[0];
  const raw =
    candidate?.providerMetadata?.shiprocketHyperlocalRate &&
    typeof candidate.providerMetadata.shiprocketHyperlocalRate === "object"
      ? (candidate.providerMetadata.shiprocketHyperlocalRate as Record<string, unknown>)
      : null;

  const controlledDecision = primary
    ? evaluateControlledTestEligibility({ outcome: primary })
    : evaluateControlledTestEligibility({
        outcome: buildProviderEvaluationOutcome({
          providerId: input.providerId,
          providerCode: "SHIPROCKET",
          providerServiceId: null,
          providerServiceCode: null,
          serviceability: input.hyperlocalResult.serviceability,
          availability: input.hyperlocalResult.availability,
          quote: {
            available: false,
            amount: null,
            providerQuoteId: null,
            estimatedDeliveryAt: null,
            estimatedDeliveryMinutes: null,
            breakdown: null,
            quotedAt: new Date().toISOString(),
            reason: "No candidates.",
          },
          cancellationPolicy: shiprocketPhase1CancellationPolicy(),
          compatibility: {
            weightCompatible: true,
            dimensionsCompatible: true,
            requirementsCompatible: true,
            scheduleCompatible: true,
          },
          warnings: [],
          providerMetadata: {},
        }),
      });

  const prerequisites: string[] = [];
  const config = buildFirstLivePreflightConfigReport();
  if (!config.pickupLocationConfigured) {
    prerequisites.push("SHIPROCKET_PICKUP_LOCATION is not configured.");
  }
  if (!controlledDecision.bookableUnderConfiguredPolicy) {
    prerequisites.push(
      "Route is not bookable under current policy and production eligibility.",
    );
  }
  if (
    !controlledDecision.normalOrchestrationBookable &&
    controlledDecision.allowsDefaultCourierAssign
  ) {
    prerequisites.push(
      "Default courier assignment is permitted only under ALLOW_PROVIDER_DEFAULT_ASSIGN with explicit live book confirmations.",
    );
  }

  return {
    routeId: SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.id,
    shiprocketPostcodesUsed: {
      pickup:
        input.hyperlocalResult.pickupPostcode ??
        SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.pickup.postalCode,
      delivery:
        input.hyperlocalResult.deliveryPostcode ??
        SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.drop.postalCode,
    },
    quote: {
      available: candidate?.quote.available ?? false,
      amountInr: candidate?.quote.amount?.amount ?? null,
      estimatedDeliveryMinutes: candidate?.quote.estimatedDeliveryMinutes ?? null,
      providerQuoteId: candidate?.quote.providerQuoteId ?? null,
      courierName:
        typeof raw?.courier_name === "string"
          ? raw.courier_name
          : ((candidate?.providerMetadata.shiprocketCourierName as
              string | undefined) ?? null),
    },
    productionOutcome: primary ?? outcomes[0]!,
    controlledDecision,
    prerequisites,
  };
}

export type FirstLivePreflightResult = {
  runId: string;
  startedAt: string;
  config: FirstLivePreflightConfigReport;
  wallet: ShiprocketWalletBalance | null;
  diagnostics: FirstLiveQuoteDiagnostics;
  fixture: typeof SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
  warnings: string[];
};
