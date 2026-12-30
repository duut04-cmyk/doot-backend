import { describe, expect, it } from "vitest";
import {
  evaluateShiprocketTrackingEligibility,
  shiprocketWebhookMatchesBookingIdentity,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.js";

const baseQuote = {
  amount: 150,
  currency: "INR",
  providerMetadata: {
    shiprocketOrderId: "90909090",
    shiprocketAwbCode: "SR987654321IN",
    shiprocketShipmentId: "44556677",
  },
};

describe("shiprocket tracking eligibility", () => {
  it("allows BOOKED, PENDING_COST and HOLD with post-AWB identity", () => {
    for (const bookingStatus of ["BOOKED", "PENDING_COST", "HOLD"] as const) {
      const result = evaluateShiprocketTrackingEligibility({
        providerCode: "SHIPROCKET",
        bookingStatus,
        deliveryStatus: bookingStatus === "BOOKED" ? "BOOKED" : "BOOKING",
        providerOrderId: "90909090",
        providerReference: "44556677",
        quoteSnapshot: baseQuote,
      });
      expect(result.eligible).toBe(true);
      if (result.eligible) {
        expect(result.resolvedOrderId).toBe("90909090");
      }
    }
  });

  it("rejects non-Shiprocket, pre-AWB and terminal deliveries", () => {
    expect(
      evaluateShiprocketTrackingEligibility({
        providerCode: "MOCK",
        bookingStatus: "BOOKED",
        deliveryStatus: "BOOKED",
        providerOrderId: "1",
        quoteSnapshot: baseQuote,
      }).eligible,
    ).toBe(false);

    expect(
      evaluateShiprocketTrackingEligibility({
        providerCode: "SHIPROCKET",
        bookingStatus: "BOOKING",
        deliveryStatus: "BOOKING",
        providerOrderId: "90909090",
        quoteSnapshot: baseQuote,
      }).eligible,
    ).toBe(false);

    expect(
      evaluateShiprocketTrackingEligibility({
        providerCode: "SHIPROCKET",
        bookingStatus: "PENDING_COST",
        deliveryStatus: "CANCELLED",
        providerOrderId: "90909090",
        quoteSnapshot: baseQuote,
      }).eligible,
    ).toBe(false);
  });

  it("rejects missing order id and missing post-AWB references", () => {
    expect(
      evaluateShiprocketTrackingEligibility({
        providerCode: "SHIPROCKET",
        bookingStatus: "PENDING_COST",
        deliveryStatus: "BOOKING",
        providerOrderId: null,
        quoteSnapshot: { amount: 1, currency: "INR" },
      }).eligible,
    ).toBe(false);

    expect(
      evaluateShiprocketTrackingEligibility({
        providerCode: "SHIPROCKET",
        bookingStatus: "PENDING_COST",
        deliveryStatus: "BOOKING",
        providerOrderId: "90909090",
        quoteSnapshot: {
          amount: 1,
          currency: "INR",
          providerMetadata: { shiprocketOrderId: "90909090" },
        },
      }).eligible,
    ).toBe(false);
  });

  it("matches webhook identity strictly by AWB or order id", () => {
    expect(
      shiprocketWebhookMatchesBookingIdentity({
        webhook: { awb: "SR987654321IN" },
        quoteSnapshot: baseQuote,
        providerOrderId: "90909090",
      }),
    ).toBe(true);

    expect(
      shiprocketWebhookMatchesBookingIdentity({
        webhook: { awb: "SR000000000IN" },
        quoteSnapshot: baseQuote,
        providerOrderId: "90909090",
      }),
    ).toBe(false);

    expect(
      shiprocketWebhookMatchesBookingIdentity({
        webhook: { srOrderId: "90909090", orderId: "90909090" },
        quoteSnapshot: baseQuote,
        providerOrderId: "90909090",
      }),
    ).toBe(true);
  });
});
