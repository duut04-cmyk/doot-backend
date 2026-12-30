import type { ProviderEvaluationOutcome } from "./orchestration.types.js";
import type { CreateOrchestrationEvaluationInput } from "./orchestration.types.js";

export function outcomeToCreateEvaluationInput(
  orchestrationRequestId: string,
  outcome: ProviderEvaluationOutcome,
): CreateOrchestrationEvaluationInput {
  const { signals } = outcome;
  const quote = signals.quote;
  const availability = signals.availability;
  return {
    orchestrationRequestId,
    providerId: signals.providerId,
    providerServiceId: signals.providerServiceId,
    providerCode: signals.providerCode,
    providerServiceCode: signals.providerServiceCode,
    status: outcome.status,
    serviceable: signals.serviceability?.serviceable ?? null,
    availabilityKnown: availability?.known ?? null,
    available: availability?.known ? availability.available : null,
    availableDriverCount: availability?.known
      ? availability.availableDriverCount
      : null,
    quoteAvailable: quote?.available ?? null,
    quoteAmount: quote?.amount?.amount ?? null,
    quoteCurrency: quote?.amount?.currency ?? null,
    estimatedDeliveryAt: quote?.estimatedDeliveryAt
      ? new Date(quote.estimatedDeliveryAt)
      : null,
    eligibilityReasons: outcome.eligibilityReasons,
    exclusionReasons: outcome.exclusionReasons,
    warnings: signals.warnings,
    score: outcome.score,
    scoreBreakdown: outcome.scoreBreakdown,
    normalizedResult: {
      serviceability: signals.serviceability,
      availability: signals.availability,
      quote: signals.quote,
      compatibility: signals.compatibility,
      cancellationPolicy: signals.cancellationPolicy,
    },
    providerMetadata: signals.providerMetadata ?? null,
    errorCategory: outcome.errorCategory,
  };
}
