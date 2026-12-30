import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js",
  () => ({
    assertControlledFirstLiveApprovedDatabase: vi.fn(() => ({
      id: "mock:test",
      kind: "postgres" as const,
      summary: "mock",
    })),
  }),
);
import { BookingService } from "../src/modules/booking/booking.service.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { PaymentWebhookService } from "../src/modules/payment/webhook/payment-webhook.service.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";
import { issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.js";
import { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";
import { isControlledFirstLiveOrchestrationOption } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.js";
import {
  resolveControlledFirstLiveStubPaymentCliInput,
  validateControlledFirstLiveStubPayment,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-stub-payment.lib.js";
import { ProviderAdapterExecutor } from "../src/modules/provider/adapters/provider-adapter-executor.js";
import { createTestRuntimeSettingsService } from "./helpers/test-runtime-settings.js";
import {
  seedControlledFirstLiveOptionReadyDelivery,
  randomCustomerId,
} from "./helpers/controlled-first-live-test-helpers.js";
import {
  seedOptionReadyDelivery,
  seedPaidPayment,
} from "./helpers/booking-test-helpers.js";
import { defaultCancellationPolicySnapshot } from "./helpers/cancellation-policy-test-helpers.js";
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { hashConfirmRequest } from "../src/modules/booking/booking.schema.js";
import { buildProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.build-provider-evaluation-outcome.js";
import { shiprocketPhase1CancellationPolicy } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      NODE_ENV: "test",
      SHIPROCKET_ENABLED: true,
      SHIPROCKET_BOOKING_ENABLED: true,
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    },
  };
});

describe("controlled first-live isolation hardening (2D.4)", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let providerRepo: InMemoryProviderRepository;
  let bookingRepo: InMemoryBookingRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let executeMock: ReturnType<typeof vi.fn>;
  let customerId: string;

  beforeEach(() => {
    initializeProviderAdapters();
    deliveryRepo = new InMemoryDeliveryRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    providerRepo = new InMemoryProviderRepository();
    bookingRepo = new InMemoryBookingRepository();
    paymentRepo = new InMemoryPaymentRepository();
    executeMock = vi.fn();
    customerId = randomCustomerId();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function bookingService() {
    return new BookingService(
      deliveryRepo,
      providerRepo,
      orchestrationRepo,
      bookingRepo,
      { execute: executeMock } as unknown as ProviderAdapterExecutor,
      paymentRepo,
      createTestRuntimeSettingsService(),
    );
  }

  function paymentService(gateway: "STUB" | "CASHFREE" = "STUB") {
    return new PaymentService(paymentRepo, deliveryRepo, orchestrationRepo, gateway);
  }

  async function seedUnknownBooking(input: {
    deliveryId: string;
    orchestrationRequestId: string;
    selectedOptionId: string;
    providerId: string;
  }) {
    const now = new Date();
    bookingRepo.bookings.push({
      id: randomUUID(),
      deliveryId: input.deliveryId,
      attemptNumber: 1,
      orchestrationRequestId: input.orchestrationRequestId,
      orchestrationOptionId: input.selectedOptionId,
      providerId: input.providerId,
      providerServiceId: null,
      providerCode: "SHIPROCKET",
      providerServiceCode: "SHIPROCKET_QUICK",
      status: "UNKNOWN",
      correlationReference: "ref-unknown",
      providerOrderId: "99999",
      providerReference: null,
      providerStatus: null,
      quotedAmount: 150,
      quotedCurrency: "INR",
      bookedAmount: null,
      bookedCurrency: null,
      providerQuoteId: "q1",
      quoteSnapshot: {
        amount: 150,
        currency: "INR",
        providerMetadata: {
          shiprocketAwbCode: "AWBTEST123",
          shiprocketShipmentId: "12345",
        },
      },
      unknownOutcome: true,
      failureCode: null,
      failureMessage: null,
      requestId: "req-unknown",
      bookedAt: null,
      failedAt: null,
      absorptionDecision: null,
      providerCostVariance: null,
      absorbedAmount: null,
      providerCostSource: null,
      providerCostVerifiedAt: null,
      statementDebitAmount: null,
      statementCreditAmount: null,
      holdReason: null,
      providerCostAudit: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  it("rejects customer confirm on controlled UNKNOWN before adapter calls", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });
    await seedUnknownBooking({
      deliveryId: seeded.deliveryId,
      orchestrationRequestId: seeded.orchestrationRequestId,
      selectedOptionId: seeded.selectedOptionId,
      providerId: seeded.providerId,
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-unk-customer",
        requestHash: hashConfirmRequest(),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY,
    });

    expect(executeMock).not.toHaveBeenCalled();
  });

  it("allows operator authorized confirm on controlled UNKNOWN and reconciles without adapter", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });
    await seedUnknownBooking({
      deliveryId: seeded.deliveryId,
      orchestrationRequestId: seeded.orchestrationRequestId,
      selectedOptionId: seeded.selectedOptionId,
      providerId: seeded.providerId,
    });

    const auth = issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      deliveryId: seeded.deliveryId,
      operation: "booking",
    });

    const result = await bookingService().confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-unk-op",
      requestHash: hashConfirmRequest(),
      controlledFirstLiveOperatorAuthorization: auth,
    });

    expect(result.success).toBe(true);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("rejects cross-delivery operator authorization reuse", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });

    const auth = issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      deliveryId: randomUUID(),
      operation: "booking",
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-cross",
        requestHash: hashConfirmRequest(),
        controlledFirstLiveOperatorAuthorization: auth,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
  });

  it("reconciles ordinary UNKNOWN booking without controlled gate", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      providerCode: "MOCK",
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });
    await seedUnknownBooking({
      deliveryId: seeded.deliveryId,
      orchestrationRequestId: seeded.orchestrationRequestId,
      selectedOptionId: seeded.selectedOptionId,
      providerId: seeded.providerId,
    });
    bookingRepo.bookings[0]!.providerCode = "MOCK";
    bookingRepo.bookings[0]!.quoteSnapshot = {
      amount: 150,
      currency: "INR",
      providerMetadata: {
        shiprocketAwbCode: "AWBMOCK1",
        shiprocketShipmentId: "2",
      },
    };

    const result = await bookingService().confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-mock-unk",
      requestHash: hashConfirmRequest(),
    });

    expect(result.success).toBe(true);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("rejects STUB operator payment in production NODE_ENV", async () => {
    const envMock = await import("../src/config/env.js");
    const original = envMock.env.NODE_ENV;
    envMock.env.NODE_ENV = "production";
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    try {
      await expect(
        paymentService().createStubPaymentForControlledFirstLiveOperator({
          deliveryId: seeded.deliveryId,
          userId: customerId,
          role: "ADMIN",
          requestId: "stub-prod",
          confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
          requestHash: "hash",
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    } finally {
      envMock.env.NODE_ENV = original;
    }
  });

  it("rejects STUB operator payment for non-controlled OPTION_READY delivery", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    await expect(
      paymentService().createStubPaymentForControlledFirstLiveOperator({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "ADMIN",
        requestId: "stub-bad",
        confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
        requestHash: "hash",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PAYMENT_NOT_ALLOWED });

    expect(paymentRepo.payments).toHaveLength(0);
  });

  it("blocks Cashfree markPaymentPaid for controlled delivery", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const payment = await paymentRepo.createPayment({
      deliveryId: seeded.deliveryId,
      customerId,
      amount: 200,
      currency: "INR",
      gateway: "CASHFREE",
      pricingSource: {
        orchestrationRequestId: seeded.orchestrationRequestId,
        orchestrationOptionId: seeded.selectedOptionId,
        quoteSnapshot: { amount: 200, currency: "INR" },
      },
    });

    const service = paymentService("CASHFREE");
    await expect(
      service.markPaymentPaid({ paymentId: payment.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY });
  });

  it("allows STUB markPaymentPaid for controlled delivery", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const payment = await paymentRepo.createPayment({
      deliveryId: seeded.deliveryId,
      customerId,
      amount: 200,
      currency: "INR",
      gateway: "STUB",
      pricingSource: {
        orchestrationRequestId: seeded.orchestrationRequestId,
        orchestrationOptionId: seeded.selectedOptionId,
        quoteSnapshot: { amount: 200, currency: "INR" },
      },
    });
    await paymentRepo.updatePaymentStatus({
      paymentId: payment.id,
      fromStatuses: ["CREATED"],
      toStatus: "PENDING",
    });

    const service = paymentService("STUB");
    const updated = await service.markPaymentPaid({ paymentId: payment.id });
    expect(updated.status).toBe("PAID");
  });

  it("payment webhook PAYMENT_SUCCESS does not PAID controlled Cashfree payment", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const payment = await paymentRepo.createPayment({
      deliveryId: seeded.deliveryId,
      customerId,
      amount: 200,
      currency: "INR",
      gateway: "CASHFREE",
      pricingSource: {
        orchestrationRequestId: seeded.orchestrationRequestId,
        orchestrationOptionId: seeded.selectedOptionId,
        quoteSnapshot: { amount: 200, currency: "INR" },
      },
    });
    await paymentRepo.updatePaymentStatus({
      paymentId: payment.id,
      fromStatuses: ["CREATED"],
      toStatus: "PENDING",
    });

    const paymentServiceInstance = paymentService("CASHFREE");
    const webhook = new PaymentWebhookService(paymentServiceInstance, paymentRepo);

    await expect(
      webhook.process({
        requestId: "wh-1",
        paymentId: payment.id,
        event: {
          eventType: "PAYMENT_SUCCESS",
          gatewayPaymentId: "cf-pay-1",
          paymentMethod: "UPI",
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY });

    const current = await paymentRepo.findById(payment.id);
    expect(current?.status).toBe("PENDING");
  });

  it("supports ordinary customer MOCK booking through confirm", async () => {
    const policySnapshot = defaultCancellationPolicySnapshot();
    executeMock.mockImplementation(async (call: { operation: string }) => {
      if (call.operation === "getCancellationPolicy") {
        return policySnapshot;
      }
      if (call.operation === "createBooking") {
        return {
          success: true,
          outcome: "BOOKED",
          providerOrderId: "MOCK-99",
          providerMetadata: {},
          status: "BOOKED",
        };
      }
      throw new Error(`Unexpected ${call.operation}`);
    });

    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      providerCode: "MOCK",
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
    });

    const result = await bookingService().confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-mock-book",
      requestHash: hashConfirmRequest(),
    });

    expect(result.success).toBe(true);
    expect(
      executeMock.mock.calls.some((call) => call[0]?.operation === "createBooking"),
    ).toBe(true);
  });

  it("selectionReason fallback detects controlled without marker flag", () => {
    expect(
      isControlledFirstLiveOrchestrationOption({
        selectionReason: "CONTROLLED_FIRST_LIVE_SHIPROCKET_DEFAULT_ASSIGN",
        controlledFirstLiveSelection: false,
      }),
    ).toBe(true);
  });

  it("migration SQL defaults existing rows to non-controlled", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "prisma/migrations/20261115140000_orchestration_controlled_first_live_marker/migration.sql",
      ),
      "utf8",
    );
    expect(sql).toMatch(/DEFAULT false/i);
    expect(sql).toMatch(/NOT NULL/i);
    expect(sql).not.toMatch(/DROP|DELETE|UPDATE/i);
  });

  it("stub payment CLI defaults to validate-only", () => {
    const cli = resolveControlledFirstLiveStubPaymentCliInput({
      deliveryId: randomUUID(),
    });
    expect(cli.validateOnly).toBe(true);
    expect(cli.execute).toBe(false);
  });

  it("validateControlledFirstLiveStubPayment reports missing confirmation", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const result = await validateControlledFirstLiveStubPayment(
      {
        deliveryId: seeded.deliveryId,
        execute: false,
        validateOnly: true,
        requestId: "v1",
        requestHash: "hash",
      },
      { deliveryRepo, orchestrationRepo },
    );
    expect(result.ok).toBe(false);
    expect(result.reasons.some((r) => r.includes("confirm-first-live-book"))).toBe(
      true,
    );
  });

  it("production eligibility remains INELIGIBLE when courier id is absent", () => {
    const outcome = buildProviderEvaluationOutcome({
      providerId: randomUUID(),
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
    expect(outcome.status).toBe("INELIGIBLE");
  });
});
