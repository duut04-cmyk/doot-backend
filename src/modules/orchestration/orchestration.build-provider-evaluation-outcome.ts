import { evaluateShiprocketHyperlocalBookingEligibility } from "../provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.js";
import { applyCancellationPolicyEligibility } from "./orchestration.cancellation-policy.js";
import { EXCLUSION_REASONS } from "./orchestration.constants.js";
import type { ProviderEvaluationOutcome } from "./orchestration.types.js";

/**
 * Single source of truth for provider orchestration eligibility from evaluation signals.
 * Used by OrchestrationProviderEvaluationService and read-only diagnostics.
 */
export function buildProviderEvaluationOutcome(
  signals: ProviderEvaluationOutcome["signals"],
): ProviderEvaluationOutcome {
  const exclusionReasons: string[] = [];

  if (signals.serviceability && !signals.serviceability.serviceable) {
    exclusionReasons.push(EXCLUSION_REASONS.ROUTE_NOT_SERVICEABLE);
  }

  if (signals.quote && !signals.quote.available) {
    exclusionReasons.push(EXCLUSION_REASONS.QUOTE_UNAVAILABLE);
  }

  if (
    signals.availability?.known === true &&
    signals.availability.available === false
  ) {
    exclusionReasons.push(EXCLUSION_REASONS.NO_DRIVER_AVAILABILITY);
  }

  const shiprocketEligibility = evaluateShiprocketHyperlocalBookingEligibility({
    providerCode: signals.providerCode,
    providerMetadata: signals.providerMetadata,
    quote: signals.quote,
  });
  if (
    !shiprocketEligibility.bookable &&
    signals.quote?.available &&
    signals.serviceability?.serviceable
  ) {
    if (
      shiprocketEligibility.reason === "NAME_RATE_GATE_DISABLED" ||
      shiprocketEligibility.reason === "MISSING_COURIER_ID"
    ) {
      exclusionReasons.push(EXCLUSION_REASONS.SHIPROCKET_COURIER_ID_UNAVAILABLE);
    } else if (
      shiprocketEligibility.reason === "AWB_POLICY_NOT_DEFAULT_ASSIGN" ||
      shiprocketEligibility.reason === "ABSORPTION_CAP_INVALID" ||
      shiprocketEligibility.reason === "MISSING_COURIER_NAME" ||
      shiprocketEligibility.reason === "INVALID_RATE"
    ) {
      exclusionReasons.push(EXCLUSION_REASONS.SHIPROCKET_NAME_RATE_BOOKING_UNAVAILABLE);
    } else {
      exclusionReasons.push(EXCLUSION_REASONS.SHIPROCKET_COURIER_ID_UNAVAILABLE);
    }
  }

  const withCancellation = applyCancellationPolicyEligibility({
    policy: signals.cancellationPolicy ?? {
      supported: false,
      allowedBeforePickup: false,
      allowedAfterPickup: false,
      fee: { type: "UNKNOWN" },
      conditions: [],
      policyKnown: false,
      source: "UNKNOWN",
    },
    exclusionReasons,
  });

  if (withCancellation.length > 0) {
    return {
      status: "INELIGIBLE",
      signals,
      exclusionReasons: withCancellation,
      eligibilityReasons: [],
      errorCategory: null,
      score: null,
      scoreBreakdown: null,
    };
  }

  if (!signals.quote?.available || !signals.serviceability?.serviceable) {
    return {
      status: "INELIGIBLE",
      signals,
      exclusionReasons: [EXCLUSION_REASONS.QUOTE_UNAVAILABLE],
      eligibilityReasons: [],
      errorCategory: null,
      score: null,
      scoreBreakdown: null,
    };
  }

  return {
    status: "ELIGIBLE",
    signals,
    exclusionReasons: [],
    eligibilityReasons: ["PROVIDER_ELIGIBLE"],
    errorCategory: null,
    score: null,
    scoreBreakdown: null,
  };
}
