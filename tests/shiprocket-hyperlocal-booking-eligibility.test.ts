import { describe, expect, it } from "vitest";
import {
  evaluateShiprocketHyperlocalBookingEligibility,
  isShiprocketHyperlocalRateBookable,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal-booking-eligibility.js";
import { resolveShiprocketCourierId } from "../src/modules/provider/adapters/shiprocket/shiprocket-metadata.util.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseShiprocketHyperlocalServiceability } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.parser.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/shiprocket");

function availableQuote(amount: number, providerQuoteId: string) {
  return {
    available: true as const,
    amount: { amount, currency: "INR" as const },
    providerQuoteId,
    estimatedDeliveryAt: null,
    estimatedDeliveryMinutes: null,
    breakdown: null,
    quotedAt: new Date().toISOString(),
    reason: null,
  };
}

describe("Shiprocket hyperlocal booking eligibility", () => {
  it("live Quick shape parses but has no assignable courier id", () => {
    const fixture = JSON.parse(
      readFileSync(
        join(fixtureDir, "hyperlocal-serviceability-live-quick-route-a.json"),
        "utf8",
      ),
    );
    const parsed = parseShiprocketHyperlocalServiceability(fixture);
    expect(parsed.candidates).toHaveLength(1);
    const candidate = parsed.candidates[0]!;
    expect(
      resolveShiprocketCourierId({
        providerMetadata: { shiprocketHyperlocalRate: candidate.raw },
        providerQuoteId: candidate.providerQuoteId,
      }),
    ).toBeNull();
    expect(
      isShiprocketHyperlocalRateBookable({
        providerCode: "SHIPROCKET",
        providerMetadata: { shiprocketHyperlocalRate: candidate.raw },
        quote: availableQuote(candidate.amountInr, candidate.providerQuoteId),
        customerNameRateBookingEnabled: false,
      }),
    ).toBe(false);
  });

  it("rates with courier_company_id are bookable", () => {
    expect(
      isShiprocketHyperlocalRateBookable({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_company_id: 501, rates: 120 },
        },
        quote: availableQuote(120, "501"),
        customerNameRateBookingEnabled: false,
      }),
    ).toBe(true);
  });

  it("name+rate is bookable when customer gate, AWB policy, and cap are set", () => {
    const result = evaluateShiprocketHyperlocalBookingEligibility({
      providerCode: "SHIPROCKET",
      providerMetadata: {
        shiprocketHyperlocalRate: {
          courier_name: "Shiprocket Quick",
          rates: 105,
        },
      },
      quote: availableQuote(105, "name:Shiprocket Quick:105"),
      customerNameRateBookingEnabled: true,
      awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
      absorptionCapConfigured: true,
    });
    expect(result).toEqual({
      bookable: true,
      reason: "NAME_AND_RATE_CUSTOMER_GATE",
    });
  });

  it("name+rate remains ineligible when feature flag disabled", () => {
    expect(
      evaluateShiprocketHyperlocalBookingEligibility({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
        },
        quote: availableQuote(105, "synthetic"),
        customerNameRateBookingEnabled: false,
        awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
        absorptionCapConfigured: true,
      }).reason,
    ).toBe("NAME_RATE_GATE_DISABLED");
  });

  it("rejects missing courier name", () => {
    expect(
      evaluateShiprocketHyperlocalBookingEligibility({
        providerCode: "SHIPROCKET",
        providerMetadata: { shiprocketHyperlocalRate: { rates: 105 } },
        quote: availableQuote(105, "synthetic"),
        customerNameRateBookingEnabled: true,
        awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
        absorptionCapConfigured: true,
      }).reason,
    ).toBe("MISSING_COURIER_NAME");
  });

  it("rejects invalid rate", () => {
    expect(
      evaluateShiprocketHyperlocalBookingEligibility({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 0 },
        },
        quote: {
          ...availableQuote(0, "synthetic"),
          amount: { amount: 0, currency: "INR" },
        },
        customerNameRateBookingEnabled: true,
        awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
        absorptionCapConfigured: true,
      }).reason,
    ).toBe("INVALID_RATE");
  });

  it("rejects wrong AWB policy", () => {
    expect(
      evaluateShiprocketHyperlocalBookingEligibility({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
        },
        quote: availableQuote(105, "synthetic"),
        customerNameRateBookingEnabled: true,
        awbCourierPolicy: "REQUIRE_QUOTE_COURIER_ID",
        absorptionCapConfigured: true,
      }).reason,
    ).toBe("AWB_POLICY_NOT_DEFAULT_ASSIGN");
  });

  it("rejects missing absorption cap", () => {
    expect(
      evaluateShiprocketHyperlocalBookingEligibility({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
        },
        quote: availableQuote(105, "synthetic"),
        customerNameRateBookingEnabled: true,
        awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
        absorptionCapConfigured: false,
      }).reason,
    ).toBe("ABSORPTION_CAP_INVALID");
  });

  it("rejects unavailable quote", () => {
    expect(
      isShiprocketHyperlocalRateBookable({
        providerCode: "SHIPROCKET",
        providerMetadata: {
          shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
        },
        quote: { ...availableQuote(105, "synthetic"), available: false },
        customerNameRateBookingEnabled: true,
        awbCourierPolicy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
        absorptionCapConfigured: true,
      }),
    ).toBe(false);
  });
});
