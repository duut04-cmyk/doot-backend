import { describe, expect, it } from "vitest";
import { evaluateControlledTestEligibility } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-test-eligibility.js";
import { buildProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.build-provider-evaluation-outcome.js";
import { shiprocketPhase1CancellationPolicy } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import { EXCLUSION_REASONS } from "../src/modules/orchestration/orchestration.constants.js";

function quickOutcomeWithoutId() {
  return buildProviderEvaluationOutcome({
    providerId: "p1",
    providerCode: "SHIPROCKET",
    providerServiceId: null,
    providerServiceCode: null,
    serviceability: {
      serviceable: true,
      providerReference: null,
      reason: null,
      availableServices: [],
      checkedAt: new Date().toISOString(),
    },
    availability: {
      known: false,
      available: false,
      availableDriverCount: null,
      drivers: null,
      checkedAt: new Date().toISOString(),
      reason: null,
    },
    quote: {
      available: true,
      amount: { amount: 105, currency: "INR" },
      providerQuoteId: "Shiprocket Quick-0",
      estimatedDeliveryAt: null,
      estimatedDeliveryMinutes: 15,
      breakdown: null,
      quotedAt: new Date().toISOString(),
      reason: null,
    },
    cancellationPolicy: shiprocketPhase1CancellationPolicy(),
    compatibility: {
      weightCompatible: true,
      dimensionsCompatible: true,
      requirementsCompatible: true,
      scheduleCompatible: true,
    },
    warnings: [],
    providerMetadata: {
      shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
    },
  });
}

describe("Controlled test eligibility", () => {
  it("keeps normal orchestration ineligible for Quick without id", () => {
    const outcome = quickOutcomeWithoutId();
    const decision = evaluateControlledTestEligibility({
      outcome,
      policy: "REQUIRE_QUOTE_COURIER_ID",
    });
    expect(decision.normalOrchestrationBookable).toBe(false);
    expect(decision.normalExclusionReasons).toContain(
      EXCLUSION_REASONS.SHIPROCKET_COURIER_ID_UNAVAILABLE,
    );
    expect(decision.bookableUnderConfiguredPolicy).toBe(false);
  });

  it("permits controlled default assignment only under ALLOW policy", () => {
    const outcome = quickOutcomeWithoutId();
    const decision = evaluateControlledTestEligibility({
      outcome,
      policy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    });
    expect(decision.normalOrchestrationBookable).toBe(false);
    expect(decision.allowsDefaultCourierAssign).toBe(true);
    expect(decision.bookableUnderConfiguredPolicy).toBe(true);
    expect(decision.warnings.length).toBeGreaterThan(0);
  });
});
