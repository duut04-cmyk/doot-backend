import type { OrchestrationEvaluationStatus } from "@prisma/client";
import type { AvailabilityResult } from "../../contracts/availability.js";
import type { NormalizedQuote } from "../../contracts/quote.js";
import type { NormalizedServiceabilityResult } from "../../contracts/serviceability.js";
import { buildProviderEvaluationOutcome } from "../../../orchestration/orchestration.build-provider-evaluation-outcome.js";
import type { ProviderEvaluationOutcome } from "../../../orchestration/orchestration.types.js";
import {
  shiprocketPhase1CancellationPolicy,
  SHIPROCKET_PROVIDER_CODE,
} from "./shiprocket.constants.js";
import { resolveShiprocketCourierId } from "./shiprocket-metadata.util.js";

export type HyperlocalDiagnosticEligibility = {
  serviceable: boolean;
  quoteAvailable: boolean;
  hasValidCourierAssignmentId: boolean;
  /** At least one production evaluation outcome with status ELIGIBLE. */
  bookable: boolean;
  exclusionReasons: string[];
  orchestrationStatus: OrchestrationEvaluationStatus;
  /** Serviceability returned a priced quote (not the same as bookable). */
  quoteSuccessful: boolean;
};

const DEFAULT_COMPATIBILITY = {
  weightCompatible: true,
  dimensionsCompatible: true,
  requirementsCompatible: true,
  scheduleCompatible: true,
} as const;

export function toHyperlocalDiagnosticEligibility(
  outcome: ProviderEvaluationOutcome,
): HyperlocalDiagnosticEligibility {
  const serviceable = outcome.signals.serviceability?.serviceable ?? false;
  const quoteAvailable = outcome.signals.quote?.available ?? false;
  const hasValidCourierAssignmentId =
    resolveShiprocketCourierId({
      providerMetadata: outcome.signals.providerMetadata,
      providerQuoteId: outcome.signals.quote?.providerQuoteId,
    }) != null;
  const amount = outcome.signals.quote?.amount?.amount;
  const quoteSuccessful = serviceable && quoteAvailable && typeof amount === "number";

  return {
    serviceable,
    quoteAvailable,
    hasValidCourierAssignmentId,
    bookable: outcome.status === "ELIGIBLE",
    exclusionReasons: [...outcome.exclusionReasons],
    orchestrationStatus: outcome.status,
    quoteSuccessful,
  };
}

/**
 * Mirrors OrchestrationProviderEvaluationService hyperlocal candidate fan-out.
 */
export function buildShiprocketHyperlocalCandidateOutcomes(input: {
  providerId: string;
  serviceability: NormalizedServiceabilityResult;
  availability: AvailabilityResult;
  candidates: Array<{
    quote: NormalizedQuote;
    providerMetadata: Record<string, unknown>;
  }>;
  sharedProviderMetadata?: Record<string, unknown>;
  warnings?: string[];
}): ProviderEvaluationOutcome[] {
  const cancellationPolicy = shiprocketPhase1CancellationPolicy();

  if (input.candidates.length === 0) {
    return [
      buildProviderEvaluationOutcome({
        providerId: input.providerId,
        providerCode: SHIPROCKET_PROVIDER_CODE,
        providerServiceId: null,
        providerServiceCode: null,
        serviceability: input.serviceability,
        availability: input.availability,
        quote: {
          available: false,
          amount: null,
          providerQuoteId: null,
          estimatedDeliveryAt: null,
          estimatedDeliveryMinutes: null,
          breakdown: null,
          quotedAt: new Date().toISOString(),
          reason: "No hyperlocal rates returned.",
        },
        cancellationPolicy,
        compatibility: { ...DEFAULT_COMPATIBILITY },
        warnings: input.warnings ?? [],
        providerMetadata: input.sharedProviderMetadata ?? {},
      }),
    ];
  }

  return input.candidates.map((candidate) =>
    buildProviderEvaluationOutcome({
      providerId: input.providerId,
      providerCode: SHIPROCKET_PROVIDER_CODE,
      providerServiceId: null,
      providerServiceCode: null,
      serviceability: input.serviceability,
      availability: input.availability,
      quote: candidate.quote,
      cancellationPolicy,
      compatibility: { ...DEFAULT_COMPATIBILITY },
      warnings: input.warnings ?? [],
      providerMetadata: {
        ...(input.sharedProviderMetadata ?? {}),
        ...candidate.providerMetadata,
      },
    }),
  );
}
