import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import type { PaymentGateway } from "../src/modules/payment/gateways/payment-gateway.interface.js";
import {
  RefundGatewayAmbiguousError,
  RefundGatewayRejectionError,
} from "../src/modules/payment/gateways/refund-gateway-outcome.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";

const gatewayMocks = vi.hoisted(() => ({
  createRefund: vi.fn<PaymentGateway["createRefund"]>(),
  getRefundStatus: vi.fn<PaymentGateway["getRefundStatus"]>(),
}));

vi.mock("../src/modules/payment/gateways/payment-gateway.registry.js", () => ({
  getPaymentGateway: () =>
    ({
      code: "STUB",
      createPaymentOrder: vi.fn(),
      getPaymentStatus: vi.fn(),
      verifyPayment: vi.fn(),
      createRefund: gatewayMocks.createRefund,
      getRefundStatus: gatewayMocks.getRefundStatus,
    }) satisfies PaymentGateway,
}));

describe("PaymentService refund ambiguity and reconciliation", () => {
  let paymentRepo: InMemoryPaymentRepository;
  let paymentId: string;
  let service: PaymentService;

  beforeEach(async () => {
    gatewayMocks.createRefund.mockReset();
    gatewayMocks.getRefundStatus.mockReset();
    gatewayMocks.getRefundStatus.mockResolvedValue({
      gatewayRefundId: "gw-refund",
      gatewayRefundReference: "cf-ref",
      status: "PENDING",
    });

    paymentRepo = new InMemoryPaymentRepository();
    const deliveryId = randomUUID();
    const customerId = randomUUID();
    const payment = await paymentRepo.createPayment({
      deliveryId,
      customerId,
      amount: 100,
      currency: "INR",
      gateway: "STUB",
      pricingSource: "ORCHESTRATION_QUOTE",
    });
    paymentId = payment.id;
    await paymentRepo.updatePaymentStatus({
      paymentId,
      fromStatuses: ["CREATED"],
      toStatus: "PAID",
      gatewayOrderId: `order-${paymentId}`,
      paidAt: new Date(),
    });
    await paymentRepo.createLedgerEntry({
      deliveryId,
      paymentId,
      type: "CUSTOMER_PAYMENT",
      direction: "CREDIT",
      amount: 100,
      currency: "INR",
      idempotencyKey: `pay-success:${paymentId}`,
    });

    service = new PaymentService(
      paymentRepo,
      new InMemoryDeliveryRepository(),
      new InMemoryOrchestrationRepository(),
      "STUB",
    );
  });

  it.each([
    ["timeout", new RefundGatewayAmbiguousError("gateway timeout")],
    ["network failure", new TypeError("fetch failed")],
    ["unexpected error", new Error("socket hang up")],
  ])("leaves refund PENDING and preserves capacity on %s", async (_label, error) => {
    gatewayMocks.createRefund.mockRejectedValue(error);

    const refund = await service.requestRefund({
      paymentId,
      amount: 40,
      idempotencyKey: `ambiguous-${_label}`,
    });

    expect(refund.status).toBe("PENDING");
    expect(refund.gatewayRefundId).toBeTruthy();
    expect(refund.failureCode).toBe("GATEWAY_OUTCOME_UNKNOWN");
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(40);

    // Remaining capacity is 60: a 61 refund must be rejected.
    await expect(
      service.requestRefund({
        paymentId,
        amount: 61,
        idempotencyKey: `overflow-${_label}`,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.REFUND_EXCEEDS_PAID });
  });

  it("releases capacity on an explicit gateway rejection", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayRejectionError("refund_not_allowed", {
        gatewayCode: "refund_not_allowed",
      }),
    );

    await expect(
      service.requestRefund({
        paymentId,
        amount: 40,
        idempotencyKey: "explicit-fail",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PAYMENT_GATEWAY_ERROR });

    const refund = await paymentRepo.findRefundByIdempotencyKey("explicit-fail");
    expect(refund?.status).toBe("FAILED");
    expect(refund?.failureCode).toBe("refund_not_allowed");
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(0);
  });

  it("returns the existing PENDING refund for a duplicate request without calling gateway again", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayAmbiguousError("gateway timeout"),
    );

    const first = await service.requestRefund({
      paymentId,
      amount: 50,
      idempotencyKey: "dup-key",
    });
    const second = await service.requestRefund({
      paymentId,
      amount: 50,
      idempotencyKey: "dup-key",
    });

    expect(first.status).toBe("PENDING");
    expect(second.id).toBe(first.id);
    expect(gatewayMocks.createRefund).toHaveBeenCalledTimes(1);
    expect(paymentRepo.refunds.size).toBe(1);
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(50);
  });

  it("reconciles a pending refund to SUCCESS after a delayed gateway response", async () => {
    // Gateway initially answers PENDING (delayed settlement).
    gatewayMocks.createRefund.mockResolvedValue({
      gatewayRefundId: "gw-delayed",
      gatewayRefundReference: "cf-delayed",
      status: "PENDING",
    });

    const refund = await service.requestRefund({
      paymentId,
      amount: 100,
      idempotencyKey: "delayed",
    });
    expect(refund.status).toBe("PENDING");
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(100);

    // Later the gateway reports SUCCESS when reconciled.
    gatewayMocks.getRefundStatus.mockResolvedValue({
      gatewayRefundId: "gw-delayed",
      gatewayRefundReference: "cf-delayed",
      status: "SUCCESS",
    });
    const reconciled = await service.reconcileRefundStatus(refund.id);

    expect(reconciled.status).toBe("SUCCESS");
    const payment = await paymentRepo.findById(paymentId);
    expect(payment?.status).toBe("REFUNDED");
    expect(payment?.refundedAmount).toBe(100);
    expect(paymentRepo.ledger.has(`refund:${refund.id}`)).toBe(true);
  });

  it("reconciles a pending refund to FAILED and releases capacity", async () => {
    gatewayMocks.createRefund.mockResolvedValue({
      gatewayRefundId: "gw-pending",
      gatewayRefundReference: "cf-pending",
      status: "PENDING",
    });
    const refund = await service.requestRefund({
      paymentId,
      amount: 60,
      idempotencyKey: "will-fail",
    });

    gatewayMocks.getRefundStatus.mockResolvedValue({
      gatewayRefundId: "gw-pending",
      gatewayRefundReference: "cf-pending",
      status: "FAILED",
    });
    const reconciled = await service.reconcileRefundStatus(refund.id);

    expect(reconciled.status).toBe("FAILED");
    expect(reconciled.failureCode).toBe("GATEWAY_REFUND_FAILED");
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(0);
  });

  it("keeps refund PENDING when reconciliation also has an unknown outcome", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayAmbiguousError("gateway timeout"),
    );
    const refund = await service.requestRefund({
      paymentId,
      amount: 60,
      idempotencyKey: "still-unknown",
    });

    gatewayMocks.getRefundStatus.mockRejectedValue(
      new RefundGatewayAmbiguousError("status query timeout"),
    );

    await expect(service.reconcileRefundStatus(refund.id)).rejects.toBeInstanceOf(
      RefundGatewayAmbiguousError,
    );
    const after = await paymentRepo.findRefundById(refund.id);
    expect(after?.status).toBe("PENDING");
    expect(after?.reconciliationAttempts).toBe(1);
    expect(after?.failureCode).toBe("GATEWAY_OUTCOME_UNKNOWN");
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(60);
  });

  it("records reconciliation attempts while gateway still reports PENDING", async () => {
    gatewayMocks.createRefund.mockResolvedValue({
      gatewayRefundId: "gw-pending",
      gatewayRefundReference: "cf-pending",
      status: "PENDING",
    });
    const refund = await service.requestRefund({
      paymentId,
      amount: 30,
      idempotencyKey: "pending-stays",
    });

    gatewayMocks.getRefundStatus.mockResolvedValue({
      gatewayRefundId: "gw-pending",
      gatewayRefundReference: "cf-pending",
      status: "PENDING",
    });
    const now = new Date("2026-12-15T12:00:00.000Z");
    const reconciled = await service.reconcileRefundStatus(refund.id, { now });

    expect(reconciled.status).toBe("PENDING");
    expect(reconciled.reconciliationAttempts).toBe(1);
    expect(reconciled.lastReconciledAt).toEqual(now);
    expect(reconciled.nextReconciliationAt).toEqual(new Date(now.getTime() + 60_000));
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(30);
  });

  it("sweeps pending refunds and isolates per-refund reconciliation errors", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayAmbiguousError("gateway timeout"),
    );
    const first = await service.requestRefund({
      paymentId,
      amount: 25,
      idempotencyKey: "sweep-1",
    });
    const second = await service.requestRefund({
      paymentId,
      amount: 25,
      idempotencyKey: "sweep-2",
    });

    gatewayMocks.getRefundStatus.mockImplementation(async (input) => {
      if (input.gatewayRefundId === first.gatewayRefundId) {
        throw new RefundGatewayAmbiguousError("status query timeout");
      }
      return {
        gatewayRefundId: input.gatewayRefundId,
        gatewayRefundReference: "cf-ref",
        status: "SUCCESS",
      };
    });

    const summary = await service.reconcilePendingRefunds();

    expect(summary).toEqual({
      examined: 2,
      succeeded: 1,
      failed: 0,
      stillPending: 0,
      errors: 1,
    });
    const failedReconcile = await paymentRepo.findRefundById(first.id);
    expect(failedReconcile?.status).toBe("PENDING");
    expect(failedReconcile?.failureCode).toBe("GATEWAY_OUTCOME_UNKNOWN");
    expect(failedReconcile?.reconciliationAttempts).toBe(1);
    expect(failedReconcile?.nextReconciliationAt).toBeInstanceOf(Date);
    expect((await paymentRepo.findRefundById(second.id))?.status).toBe("SUCCESS");
  });

  it("backs off unresolved refunds exponentially and never marks them FAILED on reconciliation errors", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayAmbiguousError("gateway timeout"),
    );
    const refund = await service.requestRefund({
      paymentId,
      amount: 40,
      idempotencyKey: "backoff-key",
    });
    gatewayMocks.getRefundStatus.mockRejectedValue(
      new RefundGatewayAmbiguousError("status query timeout"),
    );

    const t0 = new Date("2026-12-15T12:00:00.000Z");
    const first = await service.reconcilePendingRefunds({
      now: t0,
      retryBaseDelayMs: 60_000,
      retryMaxDelayMs: 600_000,
    });
    expect(first.errors).toBe(1);
    const afterFirst = await paymentRepo.findRefundById(refund.id);
    expect(afterFirst?.status).toBe("PENDING");
    expect(afterFirst?.reconciliationAttempts).toBe(1);
    expect(afterFirst?.nextReconciliationAt).toEqual(new Date(t0.getTime() + 60_000));
    const callsAfterFirst = gatewayMocks.getRefundStatus.mock.calls.length;

    // Not due yet: no extra gateway request.
    const tooEarly = await service.reconcilePendingRefunds({ now: t0 });
    expect(tooEarly.examined).toBe(0);
    expect(gatewayMocks.getRefundStatus).toHaveBeenCalledTimes(callsAfterFirst);

    // Due at t0 + 60s -> attempt 2 -> backoff 120s.
    const t1 = new Date(t0.getTime() + 60_000);
    await service.reconcilePendingRefunds({
      now: t1,
      retryBaseDelayMs: 60_000,
      retryMaxDelayMs: 600_000,
    });
    const afterSecond = await paymentRepo.findRefundById(refund.id);
    expect(afterSecond?.status).toBe("PENDING");
    expect(afterSecond?.reconciliationAttempts).toBe(2);
    expect(afterSecond?.nextReconciliationAt).toEqual(new Date(t1.getTime() + 120_000));

    // Still PENDING after repeated failed reconciliation; capacity held.
    expect(await paymentRepo.sumActiveRefundAmounts(paymentId)).toBe(40);
  });

  it("processes pending refunds in bounded batches", async () => {
    gatewayMocks.createRefund.mockRejectedValue(
      new RefundGatewayAmbiguousError("gateway timeout"),
    );
    for (const key of ["batch-1", "batch-2", "batch-3"]) {
      await service.requestRefund({ paymentId, amount: 20, idempotencyKey: key });
    }
    gatewayMocks.getRefundStatus.mockResolvedValue({
      gatewayRefundId: "gw-pending",
      gatewayRefundReference: "cf-pending",
      status: "PENDING",
    });

    const now = new Date("2026-12-15T12:00:00.000Z");
    const firstBatch = await service.reconcilePendingRefunds({ limit: 2, now });
    expect(firstBatch.examined).toBe(2);
    expect(gatewayMocks.getRefundStatus).toHaveBeenCalledTimes(2);

    const secondBatch = await service.reconcilePendingRefunds({ limit: 2, now });
    expect(secondBatch.examined).toBe(1);
    expect(gatewayMocks.getRefundStatus).toHaveBeenCalledTimes(3);
  });
});
