import { describe, expect, it } from "vitest";
import {
  mapCustomerQuotePricingFields,
  mapConfirmResponse,
} from "../src/modules/booking/booking.mapper.js";
import { toCustomerOrchestrationResult } from "../src/modules/orchestration/orchestration.mapper.js";
import type {
  CustomerBookingDto,
  ProviderBookingDto,
  QuoteSnapshot,
} from "../src/modules/booking/booking.types.js";
import type { OrchestrationRequestDto } from "../src/modules/orchestration/orchestration.types.js";

const pricingSnapshot5Percent: QuoteSnapshot = {
  amount: 150,
  currency: "INR",
  providerQuoteAmount: 150,
  platformFeePercent: 5,
  platformFeeAmount: 7.5,
  gstAmount: 28.35,
  customerPayableAmount: 185.85,
  quotedAt: "2026-12-23T06:59:00.000Z",
};

describe("customer pricing response contracts", () => {
  it("exposes the persisted platform fee percent and amounts on orchestration quotes", () => {
    const request = {
      id: "11111111-1111-4111-8111-111111111111",
      deliveryId: "22222222-2222-4222-8222-222222222222",
      requestedByUserId: "33333333-3333-4333-8333-333333333333",
      attemptNumber: 1,
      status: "COMPLETED",
      failureReason: null,
      startedAt: new Date(),
      completedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      evaluations: [],
      selectedOption: {
        id: "44444444-4444-4444-8444-444444444444",
        orchestrationRequestId: "11111111-1111-4111-8111-111111111111",
        evaluationId: "55555555-5555-4555-8555-555555555555",
        providerId: "66666666-6666-4666-8666-666666666666",
        providerCode: "MOCK",
        providerServiceId: null,
        providerServiceCode: "MOCK_BIKE",
        score: 90,
        scoreBreakdown: null,
        selectionReason: "Synthetic selection",
        quoteSnapshot: pricingSnapshot5Percent,
        availabilitySnapshot: { known: true, available: true },
        etaSnapshot: null,
        cancellationPolicySnapshot: null,
        controlledFirstLiveSelection: false,
        createdAt: new Date(),
      },
    } as unknown as OrchestrationRequestDto;

    const result = toCustomerOrchestrationResult(
      "22222222-2222-4222-8222-222222222222",
      "OPTION_READY",
      request,
    );

    expect(result.orchestration.selectedOption?.quote).toMatchObject({
      amount: 150,
      currency: "INR",
      customerPayableAmount: 185.85,
      platformFeePercent: 5,
      platformFeeAmount: 7.5,
      gstAmount: 28.35,
    });
  });

  it("exposes customer payable plus stored pricing breakdown on booking confirm responses", () => {
    const booking = {
      id: "booking-1",
      providerCode: "MOCK",
      providerServiceCode: "MOCK_BIKE",
      status: "BOOKED",
      providerReference: "REF-1",
      quoteSnapshot: pricingSnapshot5Percent,
      bookedAt: new Date("2026-12-23T06:59:00.000Z"),
    } as unknown as ProviderBookingDto;

    const result = mapConfirmResponse(
      "CUSTOMER",
      {
        id: "22222222-2222-4222-8222-222222222222",
        reference: "DOOT-1000",
        status: "BOOKED",
      },
      booking,
    );

    expect((result.booking as CustomerBookingDto).quote).toMatchObject({
      amount: 185.85,
      currency: "INR",
      providerQuoteAmount: 150,
      platformFeePercent: 5,
      platformFeeAmount: 7.5,
      gstAmount: 28.35,
      customerPayableAmount: 185.85,
    });
  });

  it("does not emit partial pricing fields when customer payable is missing", () => {
    expect(
      mapCustomerQuotePricingFields({
        amount: 150,
        currency: "INR",
        platformFeePercent: 5,
        platformFeeAmount: 7.5,
      }),
    ).toEqual({});
  });
});
