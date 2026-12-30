import { describe, expect, it } from "vitest";
import {
  buildProviderCostAdminActions,
  clampProviderCostReviewPagination,
  mapProviderCostAuditHistory,
  mapProviderCostReviewRow,
} from "../src/modules/booking/booking-provider-cost-admin.review.js";
import type { ProviderBookingDto } from "../src/modules/booking/booking.types.js";

function baseBooking(overrides?: Partial<ProviderBookingDto>): ProviderBookingDto {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    deliveryId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    attemptNumber: 1,
    orchestrationRequestId: "11111111-1111-4111-8111-111111111111",
    orchestrationOptionId: "22222222-2222-4222-8222-222222222222",
    providerId: "33333333-3333-4333-8333-333333333333",
    providerServiceId: null,
    providerCode: "SHIPROCKET",
    providerServiceCode: "HYPERLOCAL",
    status: "PENDING_COST",
    correlationReference: "CORR-1",
    providerOrderId: "90909090",
    providerReference: "55667788",
    providerStatus: null,
    quotedAmount: 120,
    quotedCurrency: "INR",
    bookedAmount: 145,
    bookedCurrency: "INR",
    providerQuoteId: "Q1",
    quoteSnapshot: {
      amount: 120,
      currency: "INR",
      customerPayableAmount: 150,
      providerMetadata: {
        shiprocketAwbCode: "SR123456789IN",
        shiprocketShipmentId: "55667788",
        shiprocketCourierName: "Delhivery",
      },
    },
    unknownOutcome: false,
    failureCode: null,
    failureMessage: null,
    requestId: "req",
    bookedAt: null,
    failedAt: null,
    absorptionDecision: "PENDING_CHARGE",
    providerCostVariance: 25,
    absorbedAmount: null,
    providerCostSource: null,
    providerCostVerifiedAt: null,
    statementDebitAmount: null,
    statementCreditAmount: null,
    holdReason: null,
    providerCostAudit: null,
    createdAt: new Date("2026-03-01T10:00:00.000Z"),
    updatedAt: new Date("2026-03-01T12:00:00.000Z"),
    ...overrides,
  };
}

describe("Provider cost admin review model", () => {
  it("clamps review queue pagination to max 50", () => {
    expect(clampProviderCostReviewPagination({ page: 0, limit: 200 })).toEqual({
      page: 1,
      limit: 50,
    });
    expect(clampProviderCostReviewPagination({ page: 3, limit: 10 })).toEqual({
      page: 3,
      limit: 10,
    });
  });

  it("maps queue row with pre-confirmation tracking", () => {
    const row = mapProviderCostReviewRow({
      booking: baseBooking(),
      delivery: {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        reference: "DOOT-ABC123",
        status: "BOOKING",
        createdAt: new Date("2026-03-01T09:00:00.000Z"),
        updatedAt: new Date("2026-03-01T12:00:00.000Z"),
      },
      latestTracking: {
        providerStatus: "IN TRANSIT",
        normalizedStatus: "IN_TRANSIT",
        receivedAt: new Date("2026-03-01T11:00:00.000Z"),
        providerTimestamp: new Date("2026-03-01T10:55:00.000Z"),
        source: "PROVIDER_WEBHOOK",
        metadata: { preConfirmationObservation: true },
      },
      cancellation: null,
      cancellationProcessing: false,
      absorptionCapInr: 28,
      now: new Date("2026-03-01T13:00:00.000Z"),
    });

    expect(row.customerConfirmationState).toBe("CONFIRMING");
    expect(row.latestTracking?.preConfirmationObservation).toBe(true);
    expect(row.absorptionCapInr).toBe(28);
    expect(row.queueBucket).toBe("pending_cost");
  });

  it("sorts provider cost audit chronologically", () => {
    const history = mapProviderCostAuditHistory([
      {
        at: "2026-03-02T10:00:00.000Z",
        source: "ACCOUNT_STATEMENT",
        decision: "ABSORBED",
        quotedProviderCost: "100",
        actualProviderCost: "110",
        variance: "10",
        absorptionAmount: "10",
        holdReason: null,
      },
      {
        at: "2026-03-01T10:00:00.000Z",
        source: "ORDER_SHOW_FREIGHT_CHARGES",
        decision: "PENDING_CHARGE",
        quotedProviderCost: "100",
        actualProviderCost: null,
        variance: null,
        absorptionAmount: null,
        holdReason: null,
      },
    ]);
    expect(history).toHaveLength(2);
    expect(history[0]?.at).toBe("2026-03-01T10:00:00.000Z");
  });

  it("exposes admin cancel when post-AWB cost hold is eligible", () => {
    const actions = buildProviderCostAdminActions({
      booking: baseBooking({ status: "HOLD", absorptionDecision: "HOLD" }),
      deliveryStatus: "BOOKING",
      cancellationProcessing: false,
    });
    expect(actions.adminCancel.available).toBe(true);
    expect(actions.reconcileFromStatement.available).toBe(false);
    expect(actions.resolveHold.available).toBe(true);
  });

  it("blocks mutations during cancellation processing", () => {
    const actions = buildProviderCostAdminActions({
      booking: baseBooking({ status: "HOLD", absorptionDecision: "HOLD" }),
      deliveryStatus: "BOOKING",
      cancellationProcessing: true,
    });
    expect(actions.adminCancel.available).toBe(false);
    expect(actions.resolveHold.available).toBe(false);
    expect(actions.reconcileFromStatement.available).toBe(false);
  });
});
