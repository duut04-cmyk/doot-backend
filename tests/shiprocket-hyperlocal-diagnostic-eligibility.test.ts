import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EXCLUSION_REASONS } from "../src/modules/orchestration/orchestration.constants.js";
import { buildProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.build-provider-evaluation-outcome.js";
import { parseShiprocketHyperlocalServiceability } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.parser.js";
import {
  buildShiprocketHyperlocalCandidateOutcomes,
  toHyperlocalDiagnosticEligibility,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-diagnostic-eligibility.js";
import { SHIPROCKET_PROVIDER_CODE } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import { shiprocketPhase1CancellationPolicy } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import type { ProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.types.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/shiprocket");

const PROVIDER_ID = "00000000-0000-4000-8000-000000000001";

function defaultUnknownAvailability() {
  return {
    known: false,
    available: false,
    availableDriverCount: null,
    drivers: null,
    checkedAt: new Date().toISOString(),
    reason: "Driver availability not provided",
  };
}

function baseSignals(
  overrides: Partial<ProviderEvaluationOutcome["signals"]> = {},
): ProviderEvaluationOutcome["signals"] {
  return {
    providerId: PROVIDER_ID,
    providerCode: SHIPROCKET_PROVIDER_CODE,
    providerServiceId: null,
    providerServiceCode: null,
    serviceability: {
      serviceable: true,
      providerReference: null,
      reason: null,
      availableServices: [],
      checkedAt: new Date().toISOString(),
    },
    availability: defaultUnknownAvailability(),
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
    providerMetadata: {},
    ...overrides,
  };
}

describe("Shiprocket hyperlocal diagnostic eligibility", () => {
  it("live Quick fixture: priced quote but not bookable (no courier id)", () => {
    const fixture = JSON.parse(
      readFileSync(
        join(fixtureDir, "hyperlocal-serviceability-live-quick-route-a.json"),
        "utf8",
      ),
    );
    const parsed = parseShiprocketHyperlocalServiceability(fixture);
    const candidate = parsed.candidates[0]!;
    const outcomes = buildShiprocketHyperlocalCandidateOutcomes({
      providerId: PROVIDER_ID,
      serviceability: {
        serviceable: true,
        providerReference: null,
        reason: null,
        availableServices: [],
        checkedAt: new Date().toISOString(),
      },
      availability: defaultUnknownAvailability(),
      candidates: [
        {
          quote: {
            available: true,
            amount: { amount: candidate.amountInr, currency: "INR" },
            providerQuoteId: candidate.providerQuoteId,
            estimatedDeliveryAt: null,
            estimatedDeliveryMinutes: candidate.estimatedDeliveryMinutes,
            breakdown: null,
            quotedAt: new Date().toISOString(),
            reason: null,
          },
          providerMetadata: { shiprocketHyperlocalRate: candidate.raw },
        },
      ],
    });

    const direct = buildProviderEvaluationOutcome(
      baseSignals({
        providerMetadata: { shiprocketHyperlocalRate: candidate.raw },
        quote: outcomes[0]!.signals.quote,
      }),
    );

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]!.status).toBe("INELIGIBLE");
    expect(outcomes[0]!.exclusionReasons).toContain(
      EXCLUSION_REASONS.SHIPROCKET_COURIER_ID_UNAVAILABLE,
    );
    expect(direct.status).toBe(outcomes[0]!.status);
    expect(direct.exclusionReasons).toEqual(outcomes[0]!.exclusionReasons);

    const diagnostic = toHyperlocalDiagnosticEligibility(outcomes[0]!);
    expect(diagnostic.serviceable).toBe(true);
    expect(diagnostic.quoteAvailable).toBe(true);
    expect(diagnostic.quoteSuccessful).toBe(true);
    expect(diagnostic.hasValidCourierAssignmentId).toBe(false);
    expect(diagnostic.bookable).toBe(false);
    expect(diagnostic.orchestrationStatus).toBe("INELIGIBLE");
  });

  it("synthetic providerQuoteId does not imply a valid assignment id", () => {
    const signals = baseSignals({
      providerMetadata: {
        shiprocketHyperlocalRate: {
          courier_name: "Shiprocket Quick",
          rates: 105,
        },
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
    });
    const outcome = buildProviderEvaluationOutcome(signals);
    const diagnostic = toHyperlocalDiagnosticEligibility(outcome);
    expect(diagnostic.hasValidCourierAssignmentId).toBe(false);
    expect(diagnostic.bookable).toBe(false);
  });

  it("numeric courier_company_id produces ELIGIBLE diagnostic", () => {
    const signals = baseSignals({
      providerMetadata: {
        shiprocketHyperlocalRate: { courier_company_id: 501, rates: 105 },
      },
      quote: {
        available: true,
        amount: { amount: 105, currency: "INR" },
        providerQuoteId: "501",
        estimatedDeliveryAt: null,
        estimatedDeliveryMinutes: 15,
        breakdown: null,
        quotedAt: new Date().toISOString(),
        reason: null,
      },
    });
    const outcome = buildProviderEvaluationOutcome(signals);
    const diagnostic = toHyperlocalDiagnosticEligibility(outcome);
    expect(diagnostic.hasValidCourierAssignmentId).toBe(true);
    expect(diagnostic.bookable).toBe(true);
    expect(diagnostic.orchestrationStatus).toBe("ELIGIBLE");
    expect(diagnostic.exclusionReasons).toHaveLength(0);
  });

  it("unavailable quote is not quoteSuccessful or bookable", () => {
    const signals = baseSignals({
      serviceability: {
        serviceable: false,
        providerReference: null,
        reason: "No couriers",
        availableServices: [],
        checkedAt: new Date().toISOString(),
      },
      quote: {
        available: false,
        amount: null,
        providerQuoteId: null,
        estimatedDeliveryAt: null,
        estimatedDeliveryMinutes: null,
        breakdown: null,
        quotedAt: new Date().toISOString(),
        reason: "Unavailable",
      },
    });
    const outcome = buildProviderEvaluationOutcome(signals);
    const diagnostic = toHyperlocalDiagnosticEligibility(outcome);
    expect(diagnostic.quoteAvailable).toBe(false);
    expect(diagnostic.quoteSuccessful).toBe(false);
    expect(diagnostic.bookable).toBe(false);
    expect(outcome.exclusionReasons).toContain(EXCLUSION_REASONS.ROUTE_NOT_SERVICEABLE);
  });

  it("fan-out helper matches direct buildProviderEvaluationOutcome per candidate", () => {
    const candidates = [
      {
        quote: baseSignals().quote!,
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Quick", rates: 99 },
        },
      },
      {
        quote: {
          ...baseSignals().quote!,
          amount: { amount: 120, currency: "INR" },
          providerQuoteId: "220",
        },
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_company_id: 220, rates: 120 },
        },
      },
    ];
    const outcomes = buildShiprocketHyperlocalCandidateOutcomes({
      providerId: PROVIDER_ID,
      serviceability: baseSignals().serviceability!,
      availability: baseSignals().availability!,
      candidates,
    });
    expect(outcomes).toHaveLength(2);
    expect(outcomes[0]!.status).toBe("INELIGIBLE");
    expect(outcomes[1]!.status).toBe("ELIGIBLE");

    const directSecond = buildProviderEvaluationOutcome({
      ...baseSignals(),
      quote: candidates[1]!.quote,
      providerMetadata: candidates[1]!.providerMetadata,
    });
    expect(outcomes[1]!.exclusionReasons).toEqual(directSecond.exclusionReasons);
    expect(outcomes[1]!.status).toBe(directSecond.status);
  });
});
