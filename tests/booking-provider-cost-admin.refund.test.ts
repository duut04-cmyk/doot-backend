import { describe, expect, it } from "vitest";
import { mapProviderCostReviewCustomerRefund } from "../src/modules/booking/booking-provider-cost-admin.refund.js";
import type { PaymentDto, RefundDto } from "../src/modules/payment/payment.types.js";

function payment(overrides?: Partial<PaymentDto>): PaymentDto {
  return {
    id: "pay-1",
    deliveryId: "del-1",
    customerId: "cust-1",
    amount: 150,
    currency: "INR",
    status: "PAID",
    gateway: "CASHFREE",
    gatewayOrderId: "order-1",
    gatewayPaymentSessionId: null,
    pricingSource: {
      orchestrationRequestId: "o-1",
      orchestrationOptionId: "opt-1",
      quoteSnapshot: { amount: 100, currency: "INR" },
    },
    paidAt: new Date("2026-03-01T10:00:00.000Z"),
    failedAt: null,
    expiredAt: null,
    refundedAmount: 0,
    isOperatorFinanceTest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function refund(overrides?: Partial<RefundDto>): RefundDto {
  return {
    id: "ref-1",
    paymentId: "pay-1",
    deliveryId: "del-1",
    amount: 150,
    currency: "INR",
    status: "SUCCESS",
    reasonCode: "CANCEL",
    reason: null,
    gatewayRefundId: "cf-ref-1",
    gatewayRefundReference: "ref-reference-1",
    idempotencyKey: "cancel-refund:cancel-1",
    requestedAt: new Date("2026-03-02T10:00:00.000Z"),
    processedAt: new Date("2026-03-02T10:05:00.000Z"),
    isOperatorFinanceTest: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("provider cost review customer refund mapping", () => {
  it("marks prepaid and complete only when refund status is SUCCESS", () => {
    const mapped = mapProviderCostReviewCustomerRefund({
      payment: payment(),
      refunds: [refund()],
      cancellationStatus: "CANCELLED",
    });
    expect(mapped.prepaid).toBe(true);
    expect(mapped.displayState).toBe("COMPLETE");
    expect(mapped.latestRefund?.gatewayRefundId).toBe("cf-ref-1");
  });

  it("does not infer refund success from Shiprocket cancellation alone", () => {
    const mapped = mapProviderCostReviewCustomerRefund({
      payment: payment(),
      refunds: [],
      cancellationStatus: "CANCELLED",
    });
    expect(mapped.displayState).toBe("NO_RECORD");
    expect(mapped.summary).toContain("no Cashfree refund record");
  });

  it("covers pending, failed, and not applicable states", () => {
    expect(
      mapProviderCostReviewCustomerRefund({
        payment: null,
        refunds: [],
        cancellationStatus: null,
      }).displayState,
    ).toBe("NO_PAYMENT");

    expect(
      mapProviderCostReviewCustomerRefund({
        payment: payment({ status: "PENDING" }),
        refunds: [],
        cancellationStatus: null,
      }).displayState,
    ).toBe("NOT_APPLICABLE");

    expect(
      mapProviderCostReviewCustomerRefund({
        payment: payment(),
        refunds: [refund({ status: "PENDING" })],
        cancellationStatus: null,
      }).displayState,
    ).toBe("PENDING");

    expect(
      mapProviderCostReviewCustomerRefund({
        payment: payment(),
        refunds: [refund({ status: "FAILED" })],
        cancellationStatus: null,
      }).displayState,
    ).toBe("FAILED");
  });
});
