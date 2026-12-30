import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingService } from "../src/modules/booking/booking.service.js";
import { OrchestrationService } from "../src/modules/orchestration/orchestration.service.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";
import { issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.js";
import { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";
import { toCustomerOrchestrationResult } from "../src/modules/orchestration/orchestration.mapper.js";
import { evaluateControlledTestEligibility } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-test-eligibility.js";
import { buildProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.build-provider-evaluation-outcome.js";
import { shiprocketPhase1CancellationPolicy } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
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
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { hashConfirmRequest } from "../src/modules/booking/booking.schema.js";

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

describe("controlled first-live customer/operator isolation", () => {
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

  function paymentService() {
    return new PaymentService(paymentRepo, deliveryRepo, orchestrationRepo, "STUB");
  }

  function orchestrationService() {
    return new OrchestrationService(
      deliveryRepo,
      providerRepo,
      orchestrationRepo,
      undefined,
      undefined,
      bookingRepo,
      createTestRuntimeSettingsService(),
    );
  }

  it("rejects customer booking for controlled selection before provider calls", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-1",
        requestHash: hashConfirmRequest(),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY,
      statusCode: 403,
    });

    expect(executeMock).not.toHaveBeenCalled();
    expect(bookingRepo.bookings).toHaveLength(0);
  });

  it("rejects customer booking bypass via forged authorization object", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-forge",
        requestHash: hashConfirmRequest(),
        controlledFirstLiveOperatorAuthorization: {
          forged: true,
        } as never,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      statusCode: 403,
    });
  });

  it("allows operator booking with issued authorization and PAID", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
    });

    executeMock.mockImplementation(async (call: { operation: string }) => {
      if (call.operation === "getCancellationPolicy") {
        return {
          supported: false,
          allowedBeforePickup: false,
          allowedAfterPickup: false,
          fee: { type: "UNKNOWN" },
          conditions: [],
          policyKnown: false,
          source: "UNKNOWN",
        };
      }
      if (call.operation === "createBooking") {
        return {
          success: true,
          outcome: "BOOKED",
          providerOrderId: "SR-1",
          providerMetadata: { shiprocketAwbCode: "AWB1" },
          status: "BOOKED",
        };
      }
      throw new Error(`Unexpected ${call.operation}`);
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
      requestId: "req-op",
      requestHash: hashConfirmRequest(),
      controlledFirstLiveOperatorAuthorization: auth,
    });

    expect(result.success).toBe(true);
    expect(executeMock).toHaveBeenCalled();
  });

  it("blocks operator booking without first-live confirmation authorization", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-noconfirm",
        requestHash: hashConfirmRequest(),
        controlledFirstLiveOperatorAuthorization:
          issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
            confirmFirstLiveBook: "WRONG_PHRASE",
            deliveryId: seeded.deliveryId,
            operation: "booking",
          }),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY,
    });
  });

  it("requires PAID before operator controlled booking", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const auth = issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      deliveryId: seeded.deliveryId,
      operation: "booking",
    });

    await expect(
      bookingService().confirm({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-unpaid",
        requestHash: hashConfirmRequest(),
        controlledFirstLiveOperatorAuthorization: auth,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PAYMENT_REQUIRED,
    });
  });

  it("rejects customer payment creation for controlled selection", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    await expect(
      paymentService().createPaymentForDelivery({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "pay-1",
        requestHash: "hash",
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY,
    });

    expect(paymentRepo.payments).toHaveLength(0);
  });

  it("allows operator STUB payment path for controlled delivery", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const result =
      await paymentService().createStubPaymentForControlledFirstLiveOperator({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "ADMIN",
        requestId: "stub-pay",
        confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
        requestHash: "hash",
      });

    expect(result.success).toBe(true);
    expect(result.data.payment.status).toBe("PAID");
    const stored = [...paymentRepo.payments.values()][0];
    expect(stored?.isOperatorFinanceTest).toBe(true);
    const ledger = [...paymentRepo.ledger.values()];
    expect(ledger.every((entry) => entry.isOperatorFinanceTest)).toBe(true);
  });

  it("blocks customer orchestration retry when controlled selection exists", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    await deliveryRepo.transitionStatus({
      deliveryId: seeded.deliveryId,
      expectedFromStatuses: ["OPTION_READY"],
      toStatus: "FAILED",
      source: "ORCHESTRATION",
      reason: "test fail",
    });

    await expect(
      orchestrationService().orchestrate({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "orch-retry",
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_ORCHESTRATION_LOCKED,
    });
  });

  it("keeps ordinary customer payment path for non-controlled deliveries", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      providerCode: "MOCK",
    });

    const pay = await paymentService().createPaymentForDelivery({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "pay-mock",
      requestHash: "hash",
    });
    expect(pay.success).toBe(true);
    expect(pay.data.payment.status).toBe("PAID");
  });

  it("hides controlled selected option from customer orchestration DTO", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const request = await orchestrationRepo.findLatestCompletedByDeliveryId(
      seeded.deliveryId,
    );
    expect(request).not.toBeNull();

    const customerView = toCustomerOrchestrationResult(
      seeded.deliveryId,
      "OPTION_READY",
      request!,
      "CUSTOMER",
    );
    expect(customerView.orchestration.selectedOption).toBeNull();
  });

  it("production eligibility stays INELIGIBLE without courier id", () => {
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
    const controlled = evaluateControlledTestEligibility({ outcome });
    expect(controlled.normalOrchestrationBookable).toBe(false);
  });
});
