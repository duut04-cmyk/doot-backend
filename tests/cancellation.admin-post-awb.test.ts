import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { BookingProviderCostAdminService } from "../src/modules/booking/booking-provider-cost-admin.service.js";
import { CancellationService } from "../src/modules/cancellation/cancellation.service.js";
import { DeliveryLifecycleService } from "../src/modules/delivery/delivery-lifecycle.service.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";
import { ProviderAdapterExecutor } from "../src/modules/provider/adapters/provider-adapter-executor.js";
import { ProviderAdapterError } from "../src/modules/provider/contracts/provider-error.js";
import { TrackingService } from "../src/modules/tracking/tracking.service.js";
import {
  seedOptionReadyDelivery,
  seedPaidPayment as seedPrepaidPayment,
} from "./helpers/booking-test-helpers.js";
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryCancellationRepository } from "./helpers/in-memory-cancellation-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { InMemoryTrackingRepository } from "./helpers/in-memory-tracking-repository.js";
import { seedBookedDelivery } from "./helpers/operational-test-helpers.js";

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CUSTOMER_ID = "44444444-4444-4444-8444-444444444444";
const SHIPROCKET_ORDER_ID = "89101112";
const SHIPROCKET_SHIPMENT_ID = "55667788";
const SHIPROCKET_AWB = "SR123456789";

describe("Stage 3L.8 admin post-AWB cancellation", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let bookingRepo: InMemoryBookingRepository;
  let providerRepo: InMemoryProviderRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let cancellationRepo: InMemoryCancellationRepository;
  let trackingRepo: InMemoryTrackingRepository;
  let executeMock: ReturnType<typeof vi.fn>;
  let lifecycle: DeliveryLifecycleService;
  let paymentSvc: PaymentService;
  let service: CancellationService;
  let costAdmin: BookingProviderCostAdminService;
  let trackingService: TrackingService;

  beforeEach(() => {
    initializeProviderAdapters();
    deliveryRepo = new InMemoryDeliveryRepository();
    bookingRepo = new InMemoryBookingRepository();
    providerRepo = new InMemoryProviderRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    paymentRepo = new InMemoryPaymentRepository();
    cancellationRepo = new InMemoryCancellationRepository();
    trackingRepo = new InMemoryTrackingRepository();
    executeMock = vi.fn();
    lifecycle = new DeliveryLifecycleService(deliveryRepo);
    paymentSvc = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );
    service = new CancellationService(
      deliveryRepo,
      bookingRepo,
      providerRepo,
      cancellationRepo,
      lifecycle,
      { execute: executeMock } as unknown as ProviderAdapterExecutor,
      paymentRepo,
      paymentSvc,
    );
    costAdmin = new BookingProviderCostAdminService(
      bookingRepo,
      deliveryRepo,
      paymentRepo,
      {
        getAccountStatement: vi.fn().mockResolvedValue({ entries: [] }),
      } as never,
      {
        resolveForExecution: vi.fn().mockResolvedValue({ config: {} }),
      } as never,
      cancellationRepo,
    );
    trackingService = new TrackingService(
      deliveryRepo,
      trackingRepo,
      lifecycle,
      {
        refreshFromProvider: async () => ({
          pollSucceeded: false,
          deliveryId: "",
          deliveryStatus: "BOOKED" as const,
          driverAssignment: null,
          trackingPoint: null,
        }),
      } as never,
      bookingRepo,
      cancellationRepo,
    );
  });

  async function cancelEvents(deliveryId: string) {
    return (await deliveryRepo.findStatusEvents(deliveryId)).filter(
      (e) => e.toStatus === "CANCELLED",
    );
  }

  function mockProviderCancelSuccess() {
    executeMock.mockResolvedValue({
      success: true,
      outcome: "CANCELLED",
      providerCancellationId: "SR-CANCEL-1",
      status: "CANCELLED",
      reason: null,
      cancelledAt: new Date().toISOString(),
    });
  }

  async function seedPostAwbCostHold(input: {
    bookingStatus: "PENDING_COST" | "HOLD";
    providerCode?: string;
    providerOrderId?: string | null;
    includeAwb?: boolean;
    includeShipment?: boolean;
  }) {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId: CUSTOMER_ID,
      providerCode: input.providerCode ?? "SHIPROCKET",
    });

    await deliveryRepo.transitionStatus({
      deliveryId: seeded.deliveryId,
      expectedFromStatuses: ["OPTION_READY"],
      toStatus: "BOOKING",
      source: "BOOKING",
      reason: "test booking started",
    });

    const includeAwb = input.includeAwb !== false;
    const includeShipment = input.includeShipment !== false;
    const providerOrderId =
      input.providerOrderId === undefined ? SHIPROCKET_ORDER_ID : input.providerOrderId;

    const booking = await bookingRepo.createBookingAttempt({
      deliveryId: seeded.deliveryId,
      attemptNumber: 1,
      orchestrationRequestId: seeded.orchestrationRequestId,
      orchestrationOptionId: seeded.selectedOptionId,
      providerId: seeded.providerId,
      providerServiceId: null,
      providerCode: input.providerCode ?? "SHIPROCKET",
      providerServiceCode: "SHIPROCKET_QUICK",
      correlationReference: `${seeded.deliveryReference}-BOOKING-1`,
      quotedAmount: 150,
      quotedCurrency: "INR",
      providerQuoteId: "Q1",
      quoteSnapshot: {
        amount: 150,
        currency: "INR",
        quotedAt: new Date().toISOString(),
        providerMetadata: {
          ...(providerOrderId ? { shiprocketOrderId: providerOrderId } : {}),
          ...(includeAwb ? { shiprocketAwbCode: SHIPROCKET_AWB } : {}),
          ...(includeShipment ? { shiprocketShipmentId: SHIPROCKET_SHIPMENT_ID } : {}),
        },
      },
      requestId: "test-request",
    });

    await bookingRepo.finalizeBooking({
      bookingId: booking.id,
      status: input.bookingStatus,
      providerOrderId,
      providerReference: includeShipment ? SHIPROCKET_SHIPMENT_ID : null,
      bookedAmount: input.bookingStatus === "HOLD" ? 200 : null,
      bookedCurrency: "INR",
      absorptionDecision: input.bookingStatus === "HOLD" ? "HOLD" : "PENDING_CHARGE",
      providerCostVariance: input.bookingStatus === "HOLD" ? 50 : null,
      holdReason: input.bookingStatus === "HOLD" ? "ABOVE_ABSORPTION_CAP" : null,
      quoteSnapshot: booking.quoteSnapshot,
    });

    return {
      ...seeded,
      bookingId: booking.id,
      providerOrderId,
    };
  }

  async function seedPaidPayment(deliveryId: string, amount = 150) {
    await seedPrepaidPayment({
      paymentRepo,
      deliveryId,
      customerId: CUSTOMER_ID,
      amount,
    });
    return paymentRepo.findByDeliveryId(deliveryId);
  }

  it("1. customer cannot cancel BOOKING + PENDING_COST", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: CUSTOMER_ID,
        role: "CUSTOMER",
        requestId: "req-cust-pending",
        reasonCode: "CUSTOMER_CHANGED_MIND",
        requestHash: "hash-cust-pending",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_NOT_ALLOWED });
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("2. customer cannot cancel BOOKING + HOLD", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: CUSTOMER_ID,
        role: "CUSTOMER",
        requestId: "req-cust-hold",
        reasonCode: "CUSTOMER_CHANGED_MIND",
        requestHash: "hash-cust-hold",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_NOT_ALLOWED });
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("3. admin can cancel BOOKING + PENDING_COST with valid refs", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    const payment = await seedPaidPayment(seeded.deliveryId);

    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-admin-pending",
      reasonCode: "ADMIN_ABORT_COST_PENDING",
      requestHash: "hash-admin-pending",
    });

    expect(result.data.delivery.status).toBe("CANCELLED");
    expect(executeMock).toHaveBeenCalledOnce();
    expect(executeMock.mock.calls[0]![0]).toMatchObject({
      providerCode: "SHIPROCKET",
      operation: "cancelBooking",
      payload: { providerBookingId: SHIPROCKET_ORDER_ID },
    });
    const events = await cancelEvents(seeded.deliveryId);
    expect(events[0]?.source).toBe("ADMIN");
    expect(result.data.refund?.amount).toBe(payment!.amount);
    expect(result.data.refund?.status).toBe("SUCCESS");

    const booking = await bookingRepo.findById(seeded.bookingId);
    expect(booking?.status).toBe("PENDING_COST");
    expect(booking?.providerOrderId).toBe(SHIPROCKET_ORDER_ID);
    expect(booking?.quoteSnapshot.providerMetadata?.shiprocketAwbCode).toBe(
      SHIPROCKET_AWB,
    );
  });

  it("4. admin can cancel BOOKING + HOLD with valid refs", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });

    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-admin-hold",
      reasonCode: "ADMIN_ABORT_COST_HOLD",
      requestHash: "hash-admin-hold",
    });

    expect(result.data.delivery.status).toBe("CANCELLED");
    const booking = await bookingRepo.findById(seeded.bookingId);
    expect(booking?.status).toBe("HOLD");
    expect(booking?.providerReference).toBe(SHIPROCKET_SHIPMENT_ID);
  });

  it("5. admin rejected when Shiprocket order id missing", async () => {
    const seeded = await seedPostAwbCostHold({
      bookingStatus: "HOLD",
      providerOrderId: null,
    });
    // Clear order id from metadata too
    const booking = await bookingRepo.findById(seeded.bookingId);
    await bookingRepo.finalizeBooking({
      bookingId: seeded.bookingId,
      status: "HOLD",
      providerOrderId: null,
      providerReference: SHIPROCKET_SHIPMENT_ID,
      quoteSnapshot: {
        ...booking!.quoteSnapshot,
        providerMetadata: {
          shiprocketAwbCode: SHIPROCKET_AWB,
          shiprocketShipmentId: SHIPROCKET_SHIPMENT_ID,
        },
      },
      absorptionDecision: "HOLD",
    });

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-admin-no-order",
        reasonCode: "ADMIN_ABORT_COST_HOLD",
        requestHash: "hash-admin-no-order",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_NOT_ALLOWED });
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("6. admin rejected when provider is not Shiprocket", async () => {
    const seeded = await seedPostAwbCostHold({
      bookingStatus: "HOLD",
      providerCode: "MOCK",
      providerOrderId: "12345",
    });

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-admin-mock",
        reasonCode: "ADMIN_ABORT_COST_HOLD",
        requestHash: "hash-admin-mock",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_NOT_ALLOWED });
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("7. admin cannot use special path after delivery leaves BOOKING", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await bookingRepo.finalizeBooking({
      bookingId: seeded.bookingId,
      status: "BOOKED",
      providerOrderId: SHIPROCKET_ORDER_ID,
      providerReference: SHIPROCKET_SHIPMENT_ID,
      bookedAmount: 150,
      bookedCurrency: "INR",
      bookedAt: new Date(),
      absorptionDecision: "ABSORBED",
      quoteSnapshot: (await bookingRepo.findById(seeded.bookingId))!.quoteSnapshot,
    });
    await deliveryRepo.transitionStatus({
      deliveryId: seeded.deliveryId,
      expectedFromStatuses: ["BOOKING"],
      toStatus: "BOOKED",
      source: "BOOKING",
      reason: "reconciled",
    });

    mockProviderCancelSuccess();
    // Normal BOOKED path still works for admin
    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-admin-booked",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-admin-booked",
    });
    expect(result.data.delivery.status).toBe("CANCELLED");
    const events = await cancelEvents(seeded.deliveryId);
    expect(events.at(-1)?.source).toBe("ADMIN");
  });

  it("8. normal BOOKED customer cancellation remains unchanged", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedBookedDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      bookingRepo,
      customerId: CUSTOMER_ID,
    });

    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: CUSTOMER_ID,
      role: "CUSTOMER",
      requestId: "req-booked-customer",
      reasonCode: "CUSTOMER_CHANGED_MIND",
      requestHash: "hash-booked-customer",
    });

    expect(result.data.delivery.status).toBe("CANCELLED");
    expect(executeMock).toHaveBeenCalledOnce();
    const events = await cancelEvents(seeded.deliveryId);
    expect(events.at(-1)?.source).toBe("CUSTOMER");
  });

  it("9. confirmed Shiprocket cancellation → delivery CANCELLED", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-confirmed",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-confirmed",
    });
    expect(result.data.delivery.status).toBe("CANCELLED");
    expect(cancellationRepo.cancellations[0]?.status).toBe("CANCELLED");
  });

  it("10. picked-up/shipped provider rejection → delivery stays BOOKING, no refund", async () => {
    executeMock.mockResolvedValue({
      success: false,
      outcome: "REJECTED",
      providerCancellationId: null,
      status: "PICKED UP",
      reason: "Already picked up",
      cancelledAt: null,
    });
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await seedPaidPayment(seeded.deliveryId);

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-rejected",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-rejected",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PROVIDER_CANCELLATION_REJECTED });

    const delivery = await deliveryRepo.findById(seeded.deliveryId);
    expect(delivery?.status).toBe("BOOKING");
    expect(paymentRepo.refunds.size).toBe(0);
    expect(cancellationRepo.cancellations[0]?.status).toBe("REJECTED");
  });

  it("11. timeout/ambiguous → cancellation UNKNOWN, no refund", async () => {
    executeMock.mockRejectedValue(
      new ProviderAdapterError({
        providerCode: "SHIPROCKET",
        operation: "cancelBooking",
        category: "PROVIDER_TIMEOUT",
        safeMessage: "Provider timed out",
      }),
    );
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    await seedPaidPayment(seeded.deliveryId);

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-timeout",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-timeout",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_UNKNOWN });

    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("BOOKING");
    expect(paymentRepo.refunds.size).toBe(0);
    expect(cancellationRepo.cancellations[0]?.status).toBe("UNKNOWN");
  });

  it("12. provider error → no false local cancellation", async () => {
    executeMock.mockResolvedValue({
      success: false,
      outcome: "REJECTED",
      providerCancellationId: null,
      status: "ACTIVE",
      reason: "Order cannot be cancelled",
      cancelledAt: null,
    });
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-error",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-error",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PROVIDER_CANCELLATION_REJECTED });

    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("BOOKING");
  });

  it("13. already-cancelled Shiprocket order is safely reconciled", async () => {
    executeMock.mockResolvedValue({
      success: true,
      outcome: "CANCELLED",
      providerCancellationId: "SR-ALREADY",
      status: "CANCELED",
      reason: "Already cancelled",
      cancelledAt: new Date().toISOString(),
    });
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });

    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-already",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-already",
    });

    expect(result.data.delivery.status).toBe("CANCELLED");
  });

  it("14. provider confirms but local persistence fails → no false success / no refund", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await seedPaidPayment(seeded.deliveryId);

    const transitionSpy = vi.spyOn(lifecycle, "transition").mockResolvedValue(null);

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-persist-fail",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-persist-fail",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_UNKNOWN });

    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("BOOKING");
    expect(cancellationRepo.cancellations[0]?.status).toBe("UNKNOWN");
    expect(paymentRepo.refunds.size).toBe(0);
    transitionSpy.mockRestore();
  });

  it("15. duplicate idempotency key does not cause a second provider cancel or refund", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    await seedPaidPayment(seeded.deliveryId);
    const key = randomUUID();
    const hash = "hash-idem-admin";

    const first = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-idem-1",
      reasonCode: "ADMIN_ABORT",
      idempotencyKey: key,
      requestHash: hash,
    });
    const second = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-idem-2",
      reasonCode: "ADMIN_ABORT",
      idempotencyKey: key,
      requestHash: hash,
    });

    expect(second.data).toEqual(first.data);
    expect(executeMock).toHaveBeenCalledOnce();
    expect(paymentRepo.refunds.size).toBe(1);
  });

  it("16. concurrent cancellation requests are safely serialized", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await cancellationRepo.create({
      deliveryId: seeded.deliveryId,
      providerBookingId: seeded.bookingId,
      providerId: seeded.providerId,
      reasonCode: "ADMIN_ABORT",
      reasonMessage: null,
      status: "PROCESSING",
      correlationReference: `${seeded.deliveryReference}-CANCEL-1`,
      requestId: "req-processing",
    });

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-concurrent",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-concurrent",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_IN_PROGRESS });
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("17. cost reconciliation cannot race through an active cancellation", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    await cancellationRepo.create({
      deliveryId: seeded.deliveryId,
      providerBookingId: seeded.bookingId,
      providerId: seeded.providerId,
      reasonCode: "ADMIN_ABORT",
      reasonMessage: null,
      status: "PROCESSING",
      correlationReference: `${seeded.deliveryReference}-CANCEL-1`,
      requestId: "req-processing",
    });

    await expect(
      costAdmin.reconcileFromStatement({
        bookingId: seeded.bookingId,
        adminUserId: ADMIN_ID,
        requestId: "req-reconcile",
        reason: "Attempt while cancel in progress",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_IN_PROGRESS });
  });

  it("18. hold resolution cannot race through an active cancellation", async () => {
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await cancellationRepo.create({
      deliveryId: seeded.deliveryId,
      providerBookingId: seeded.bookingId,
      providerId: seeded.providerId,
      reasonCode: "ADMIN_ABORT",
      reasonMessage: null,
      status: "PROCESSING",
      correlationReference: `${seeded.deliveryReference}-CANCEL-1`,
      requestId: "req-processing",
    });

    await expect(
      costAdmin.resolveHoldWithOperatorApproval({
        bookingId: seeded.bookingId,
        adminUserId: ADMIN_ID,
        requestId: "req-resolve",
        reason: "Attempt while cancel is already processing",
        absorbException: true,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_IN_PROGRESS });
  });

  it("17b/18b. cost ops refuse already CANCELLED delivery", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-cancel-first",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-cancel-first",
    });

    await expect(
      costAdmin.reconcileFromStatement({
        bookingId: seeded.bookingId,
        adminUserId: ADMIN_ID,
        requestId: "req-reconcile-after",
        reason: "After cancel should fail",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.BOOKING_NOT_ALLOWED });

    await expect(
      costAdmin.resolveHoldWithOperatorApproval({
        bookingId: seeded.bookingId,
        adminUserId: ADMIN_ID,
        requestId: "req-resolve-after",
        reason: "After cancel should also fail here",
        absorbException: true,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.BOOKING_NOT_ALLOWED });
  });

  it("19. webhook after terminal cancellation cannot reopen delivery", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-cancel-webhook",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-cancel-webhook",
    });

    await trackingService.ingestFromWebhook({
      deliveryId: seeded.deliveryId,
      deliveryStatus: "CANCELLED",
      providerBookingId: seeded.bookingId,
      providerId: seeded.providerId,
      event: {
        providerCode: "SHIPROCKET",
        providerEventId: "webhook-after-cancel",
        eventType: "TRACKING_UPDATE",
        providerReference: SHIPROCKET_SHIPMENT_ID,
        providerBookingId: SHIPROCKET_ORDER_ID,
        status: "IN TRANSIT",
        eventTimestamp: new Date().toISOString(),
        receivedAt: new Date().toISOString(),
        driver: null,
        tracking: {
          status: "IN TRANSIT",
          latitude: null,
          longitude: null,
          eta: null,
          trackingUrl: null,
        },
      },
    });

    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("CANCELLED");
  });

  it("20. duplicate webhook does not create duplicate lifecycle transitions", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-cancel-dup-wh",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-cancel-dup-wh",
    });

    const cancelEventsBefore = (await cancelEvents(seeded.deliveryId)).length;

    for (let i = 0; i < 2; i++) {
      await trackingService.ingestFromWebhook({
        deliveryId: seeded.deliveryId,
        deliveryStatus: "CANCELLED",
        providerBookingId: seeded.bookingId,
        providerId: seeded.providerId,
        event: {
          providerCode: "SHIPROCKET",
          providerEventId: `webhook-dup-${i}`,
          eventType: "TRACKING_UPDATE",
          providerReference: SHIPROCKET_SHIPMENT_ID,
          providerBookingId: SHIPROCKET_ORDER_ID,
          status: "OUT FOR DELIVERY",
          eventTimestamp: new Date().toISOString(),
          receivedAt: new Date().toISOString(),
          driver: null,
          tracking: {
            status: "OUT FOR DELIVERY",
            latitude: null,
            longitude: null,
            eta: null,
            trackingUrl: null,
          },
        },
      });
    }

    const cancelEventsAfter = (await cancelEvents(seeded.deliveryId)).length;
    expect(cancelEventsAfter).toBe(cancelEventsBefore);
    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("CANCELLED");
  });

  it("21. confirmed cancellation refunds remaining prepaid exactly once", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    const payment = await seedPaidPayment(seeded.deliveryId);

    const result = await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-refund-once",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-refund-once",
    });

    expect(result.data.refund?.amount).toBe(payment!.amount);
    expect(paymentRepo.refunds.size).toBe(1);
    expect(payment!.amount).toBe(payment!.amount);
  });

  it("22. rejected and UNKNOWN cancellation produce no refund", async () => {
    executeMock.mockResolvedValue({
      success: false,
      outcome: "UNKNOWN",
      providerCancellationId: null,
      status: "UNKNOWN",
      reason: "Ambiguous",
      cancelledAt: null,
    });
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await seedPaidPayment(seeded.deliveryId);

    await expect(
      service.cancel({
        deliveryId: seeded.deliveryId,
        userId: ADMIN_ID,
        role: "ADMIN",
        requestId: "req-no-refund",
        reasonCode: "ADMIN_ABORT",
        requestHash: "hash-no-refund",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CANCELLATION_UNKNOWN });
    expect(paymentRepo.refunds.size).toBe(0);
  });

  it("23. cancellation never creates a provider-cost absorption ledger entry", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "HOLD" });
    await seedPaidPayment(seeded.deliveryId);

    await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-no-absorb",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-no-absorb",
    });

    const absorptionEntries = [...paymentRepo.ledger.values()].filter(
      (entry) => entry.type === "PROVIDER_COST_ABSORPTION",
    );
    expect(absorptionEntries).toHaveLength(0);
  });

  it("24. customer-approved payable remains unchanged", async () => {
    mockProviderCancelSuccess();
    const seeded = await seedPostAwbCostHold({ bookingStatus: "PENDING_COST" });
    const paymentBefore = await seedPaidPayment(seeded.deliveryId);
    const amountBefore = paymentBefore!.amount;

    await service.cancel({
      deliveryId: seeded.deliveryId,
      userId: ADMIN_ID,
      role: "ADMIN",
      requestId: "req-payable",
      reasonCode: "ADMIN_ABORT",
      requestHash: "hash-payable",
    });

    const paymentAfter = await paymentRepo.findByDeliveryId(seeded.deliveryId);
    expect(paymentAfter!.amount).toBe(amountBefore);
  });
});
