import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { BookingService } from "../src/modules/booking/booking.service.js";
import { hashConfirmRequest } from "../src/modules/booking/booking.schema.js";
import type { QuoteSnapshot } from "../src/modules/booking/booking.types.js";
import { DeliveryService } from "../src/modules/delivery/delivery.service.js";
import * as orchestrationEligibility from "../src/modules/orchestration/orchestration.eligibility.js";
import { OrchestrationProviderEvaluationService } from "../src/modules/orchestration/orchestration.provider-evaluation.js";
import { OrchestrationService } from "../src/modules/orchestration/orchestration.service.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";
import type { ProviderAdapterExecutor } from "../src/modules/provider/adapters/provider-adapter-executor.js";
import { enrichQuoteSnapshotWithCustomerPricing } from "../src/modules/pricing/customer-delivery-pricing.js";
import { RuntimeSettingsService } from "../src/modules/runtime-settings/runtime-settings.service.js";
import { WaitlistPricingPolicyResolver } from "../src/modules/waitlist/waitlist.pricing-policy.resolver.js";
import type {
  IWaitlistCustomerIdentityRepository,
  IWaitlistPricingPolicyRepository,
} from "../src/modules/waitlist/waitlist.repository.js";
import { resolveWaitlistPromotionWindow } from "../src/modules/waitlist/waitlist.time.js";
import type { WaitlistRegistrationPolicyRecord } from "../src/modules/waitlist/waitlist.types.js";
import { knownFixedFeeCancellationPolicy } from "./helpers/cancellation-policy-test-helpers.js";
import {
  seedOptionReadyDelivery,
  seedPaidPayment,
} from "./helpers/booking-test-helpers.js";
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { InMemoryRuntimeSettingsRepository } from "./helpers/in-memory-runtime-settings-repository.js";
import { phoneValue } from "./helpers/phone-test-helpers.js";
import { seedOrchestrationMockProvider } from "./helpers/provider-adapter-test-helpers.js";
import { createTestRuntimeSettingsService } from "./helpers/test-runtime-settings.js";

class FakeWaitlistRepository implements IWaitlistPricingPolicyRepository {
  readonly queries: string[] = [];
  private readonly byEmail: Map<string, WaitlistRegistrationPolicyRecord>;

  constructor(registrations: WaitlistRegistrationPolicyRecord[] = []) {
    this.byEmail = new Map(
      registrations.map((registration) => [
        registration.email.trim().toLowerCase(),
        registration,
      ]),
    );
  }

  async findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistrationPolicyRecord | null> {
    this.queries.push(normalizedEmail);
    return this.byEmail.get(normalizedEmail) ?? null;
  }
}

class FakeCustomerIdentityRepository implements IWaitlistCustomerIdentityRepository {
  readonly queries: string[] = [];

  constructor(
    private readonly emailsByCustomerId: Record<string, string | null | Error>,
  ) {}

  async findCustomerEmailById(customerId: string): Promise<string | null> {
    this.queries.push(customerId);
    const value = this.emailsByCustomerId[customerId];
    if (value instanceof Error) {
      throw value;
    }
    return value ?? null;
  }
}

function makeRegistration(
  overrides: Partial<WaitlistRegistrationPolicyRecord> = {},
): WaitlistRegistrationPolicyRecord {
  const promotion = resolveWaitlistPromotionWindow();
  return {
    id: randomUUID(),
    email: "eligible@example.com",
    status: "REGISTERED",
    eligibilityStatus: "ELIGIBLE",
    registeredAt: new Date("2026-12-20T00:00:00.000Z"),
    promotionStartsAt: promotion.startsAt,
    promotionEndsAt: promotion.endsAt,
    ...overrides,
  };
}

function makeResolver(input: {
  at: Date;
  customerId?: string;
  customerEmail?: string | null | Error;
  registrations?: WaitlistRegistrationPolicyRecord[];
}) {
  const waitlistRepo = new FakeWaitlistRepository(input.registrations ?? []);
  const identities = new FakeCustomerIdentityRepository(
    input.customerId ? { [input.customerId]: input.customerEmail ?? null } : {},
  );
  const resolver = new WaitlistPricingPolicyResolver(
    waitlistRepo,
    () => input.at,
    identities,
  );
  return { resolver, waitlistRepo, identities };
}

function runtimeSettingsWithFee(feePercent?: number): RuntimeSettingsService {
  const repository = new InMemoryRuntimeSettingsRepository();
  if (feePercent !== undefined) {
    const now = new Date();
    repository.settings.set("PLATFORM_SERVICE_FEE_PERCENT", {
      key: "PLATFORM_SERVICE_FEE_PERCENT",
      intValue: feePercent,
      version: 1,
      updatedByUserId: randomUUID(),
      createdAt: now,
      updatedAt: now,
    });
  }
  return new RuntimeSettingsService(repository);
}

function eligibleOutcome(input: {
  providerId: string;
  providerCode: string;
  amount: number;
}) {
  return {
    status: "ELIGIBLE" as const,
    signals: {
      providerId: input.providerId,
      providerCode: input.providerCode,
      providerServiceId: null,
      providerServiceCode: "MOCK_BIKE",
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
        amount: { amount: input.amount, currency: "INR" },
        providerQuoteId: "Q1",
        estimatedDeliveryAt: null,
        estimatedDeliveryMinutes: 60,
        breakdown: null,
        quotedAt: new Date().toISOString(),
        reason: null,
      },
      compatibility: {
        weightCompatible: true,
        dimensionsCompatible: true,
        requirementsCompatible: true,
        scheduleCompatible: true,
      },
      warnings: [],
      providerMetadata: {},
      cancellationPolicy: knownFixedFeeCancellationPolicy(),
    },
    exclusionReasons: [],
    eligibilityReasons: ["PROVIDER_ELIGIBLE"],
    errorCategory: null,
    score: null,
    scoreBreakdown: null,
  };
}

describe("Waitlist pricing integration — authoritative quote snapshot", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let providerRepo: InMemoryProviderRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let providerId: string;
  let customerId: string;
  let evaluateMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    deliveryRepo = new InMemoryDeliveryRepository();
    providerRepo = new InMemoryProviderRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    customerId = randomUUID();
    evaluateMock = vi.fn();
    vi.spyOn(
      orchestrationEligibility,
      "isProviderOrchestrationCandidate",
    ).mockReturnValue(true);
    providerId = await seedOrchestrationMockProvider(providerRepo, {
      code: "MOCK_A",
      priority: 1,
    });
    evaluateMock.mockImplementation(async () =>
      eligibleOutcome({
        providerId,
        providerCode: "MOCK_A",
        amount: 150,
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function createDelivery() {
    const created = await new DeliveryService(deliveryRepo).createDelivery({
      customerId,
      body: {
        pickup: {
          addressText: "Pickup",
          contactName: "A",
          contactPhone: phoneValue("+91", "9876543210"),
        },
        drop: {
          addressText: "Drop",
          contactName: "B",
          contactPhone: phoneValue("+91", "9811122233"),
        },
        package: {
          packageType: "FOOD",
          weightKg: 1.5,
          sizeTier: "MEDIUM",
          quantity: 1,
        },
        requirements: [],
        schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
        compliance: { accepted: true },
      },
      idempotencyKey: randomUUID(),
    });
    return created.data.id;
  }

  async function orchestrateForQuote(input: {
    resolver: WaitlistPricingPolicyResolver;
    regularFeePercent?: number;
    extraInput?: Record<string, unknown>;
  }): Promise<{ deliveryId: string; quoteSnapshot: QuoteSnapshot }> {
    const deliveryId = await createDelivery();
    const evaluationService = {
      evaluateProvider: evaluateMock,
    } as unknown as OrchestrationProviderEvaluationService;
    const service = new OrchestrationService(
      deliveryRepo,
      providerRepo,
      orchestrationRepo,
      evaluationService,
      15_000,
      new InMemoryBookingRepository(),
      runtimeSettingsWithFee(input.regularFeePercent),
      input.resolver,
    );
    const request = {
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-waitlist-quote",
      ...(input.extraInput ?? {}),
    } as unknown as Parameters<OrchestrationService["orchestrate"]>[0];
    const result = await service.orchestrate(request);
    expect(result.data.status).toBe("OPTION_READY");
    const option = orchestrationRepo.options.at(-1);
    expect(option).toBeTruthy();
    return {
      deliveryId,
      quoteSnapshot: option!.quoteSnapshot as QuoteSnapshot,
    };
  }

  it("grants eligible registered customer 5% with unchanged fees and GST basis", async () => {
    const inPromotion = new Date("2027-02-15T00:00:00.000Z");
    const { resolver, identities } = makeResolver({
      at: inPromotion,
      customerId,
      customerEmail: "  Eligible@Example.COM ",
      registrations: [makeRegistration()],
    });

    const { quoteSnapshot } = await orchestrateForQuote({ resolver });

    expect(identities.queries).toEqual([customerId]);
    expect(quoteSnapshot).toMatchObject({
      amount: 150,
      providerQuoteAmount: 150,
      platformFeePercent: 5,
      platformFeeAmount: 7.5,
      gstAmount: 28.35,
      customerPayableAmount: 185.85,
    });
  });

  it("preserves the existing runtime-configurable regular fee for non-waitlisted customers", async () => {
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail: "regular@example.com",
      registrations: [],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      regularFeePercent: 13,
    });

    expect(quoteSnapshot).toMatchObject({
      platformFeePercent: 13,
      platformFeeAmount: 19.5,
      gstAmount: 30.51,
      customerPayableAmount: 200.01,
    });
  });

  it.each([
    ["ineligible registration", makeRegistration({ eligibilityStatus: "INELIGIBLE" })],
    ["unsubscribed registration", makeRegistration({ status: "UNSUBSCRIBED" })],
    [
      "registration after cutoff",
      makeRegistration({
        registeredAt: new Date("2027-01-12T18:29:59.001Z"),
      }),
    ],
    [
      "mismatched waitlist email",
      makeRegistration({ email: "someone.else@example.com" }),
    ],
    [
      "invalid promotion window",
      makeRegistration({
        promotionStartsAt: new Date("2027-04-13T00:00:00.000Z"),
        promotionEndsAt: new Date("2027-01-13T00:00:00.000Z"),
      }),
    ],
  ])("returns regular fee for %s", async (_label, registration) => {
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail: "eligible@example.com",
      registrations: [registration],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      regularFeePercent: 10,
    });

    expect(quoteSnapshot.platformFeePercent).toBe(10);
    expect(quoteSnapshot.customerPayableAmount).toBe(194.7);
  });

  it.each([
    ["immediately before promotion start", new Date("2027-01-12T18:29:59.999Z"), 10],
    ["exactly at promotion start", new Date("2027-01-12T18:30:00.000Z"), 5],
    ["immediately before promotion end", new Date("2027-04-12T18:29:59.999Z"), 5],
    ["exactly at promotion end", new Date("2027-04-12T18:30:00.000Z"), 10],
  ])("resolves %s to %s%%", async (_label, at, expectedFee) => {
    const { resolver } = makeResolver({
      at,
      customerId,
      customerEmail: "eligible@example.com",
      registrations: [makeRegistration()],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      regularFeePercent: 10,
    });

    expect(quoteSnapshot.platformFeePercent).toBe(expectedFee);
  });

  it("ignores client-supplied email, fee percentage, and promo flags", async () => {
    const attackerCustomerId = customerId;
    const { resolver, identities } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId: attackerCustomerId,
      customerEmail: "actual.customer@example.com",
      registrations: [makeRegistration({ email: "spoofed@example.com" })],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      extraInput: {
        email: "spoofed@example.com",
        customerEmail: "spoofed@example.com",
        platformFeePercent: 5,
        promotionApplied: true,
        waitlistEligible: true,
      },
    });

    expect(identities.queries).toEqual([customerId]);
    expect(quoteSnapshot.platformFeePercent).toBe(10);
    expect(quoteSnapshot.customerPayableAmount).toBe(194.7);
  });

  it("does not let customer A receive customer B's waitlist eligibility", async () => {
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail: "customer.a@example.com",
      registrations: [makeRegistration({ email: "customer.b@example.com" })],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      regularFeePercent: 10,
    });

    expect(quoteSnapshot.platformFeePercent).toBe(10);
    expect(quoteSnapshot.customerPayableAmount).toBe(194.7);
  });

  it.each([
    ["missing persisted customer", null],
    ["invalid/trailing empty persisted customer", "   "],
    ["identity lookup failure", new Error("database lookup failed")],
  ])("fails closed to regular fee on %s", async (_label, customerEmail) => {
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail,
      registrations: [makeRegistration({ email: "eligible@example.com" })],
    });

    const { quoteSnapshot } = await orchestrateForQuote({
      resolver,
      regularFeePercent: 10,
    });

    expect(quoteSnapshot.platformFeePercent).toBe(10);
    expect(quoteSnapshot.customerPayableAmount).toBe(194.7);
  });
});

describe("Waitlist pricing integration — booking requote and frozen snapshots", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let providerRepo: InMemoryProviderRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let bookingRepo: InMemoryBookingRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let executeMock: ReturnType<typeof vi.fn>;
  let customerId: string;
  let operations: string[];

  beforeEach(() => {
    initializeProviderAdapters();
    deliveryRepo = new InMemoryDeliveryRepository();
    providerRepo = new InMemoryProviderRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    bookingRepo = new InMemoryBookingRepository();
    paymentRepo = new InMemoryPaymentRepository();
    executeMock = vi.fn();
    customerId = randomUUID();
    operations = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function configureBookingExecuteMock() {
    executeMock.mockImplementation(async (input: { operation: string }) => {
      operations.push(input.operation);
      if (input.operation === "getCancellationPolicy") {
        return knownFixedFeeCancellationPolicy();
      }
      if (input.operation === "getQuote") {
        return {
          available: true,
          amount: { amount: 150, currency: "INR" },
          providerQuoteId: "Q2",
          estimatedDeliveryAt: null,
          estimatedDeliveryMinutes: 30,
          breakdown: null,
          quotedAt: new Date().toISOString(),
          reason: null,
        };
      }
      if (input.operation === "createBooking") {
        return {
          success: true,
          outcome: "BOOKED",
          providerBookingId: "PO-WAITLIST",
          providerReference: "REF-WAITLIST",
          status: "CONFIRMED",
          bookedAt: new Date().toISOString(),
          estimatedPickupAt: null,
          estimatedDeliveryAt: null,
          trackingUrl: null,
          driver: null,
          service: null,
          reason: null,
          amount: { amount: 150, currency: "INR" },
        };
      }
      throw new Error(`Unexpected operation ${input.operation}`);
    });
  }

  function buildBookingService(resolver: WaitlistPricingPolicyResolver) {
    const executor = {
      execute: executeMock,
    } as unknown as ProviderAdapterExecutor;
    return new BookingService(
      deliveryRepo,
      providerRepo,
      orchestrationRepo,
      bookingRepo,
      executor,
      paymentRepo,
      createTestRuntimeSettingsService(),
      resolver,
    );
  }

  function snapshotAtFee(input: {
    feePercent: number;
    quotedAt: string;
  }): QuoteSnapshot {
    return enrichQuoteSnapshotWithCustomerPricing(
      {
        amount: 150,
        currency: "INR",
        providerQuoteId: "Q1",
        quotedAt: input.quotedAt,
      },
      input.feePercent,
    );
  }

  it("re-evaluates waitlist eligibility when stale quote is replaced", async () => {
    configureBookingExecuteMock();
    const staleQuotedAt = new Date(Date.now() - 600_000).toISOString();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: snapshotAtFee({ feePercent: 10, quotedAt: staleQuotedAt }),
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail: "eligible@example.com",
      registrations: [makeRegistration()],
    });

    await buildBookingService(resolver).confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-waitlist-requote",
      requestHash: hashConfirmRequest(),
    });

    expect(operations).toContain("getQuote");
    expect(bookingRepo.bookings[0]?.quoteSnapshot).toMatchObject({
      platformFeePercent: 5,
      platformFeeAmount: 7.5,
      gstAmount: 28.35,
      customerPayableAmount: 185.85,
      providerQuoteId: "Q2",
    });
  });

  it("uses regular fee when stale quote requote occurs outside promotion", async () => {
    configureBookingExecuteMock();
    const staleQuotedAt = new Date(Date.now() - 600_000).toISOString();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: snapshotAtFee({ feePercent: 5, quotedAt: staleQuotedAt }),
    });
    await seedPaidPayment({ paymentRepo, deliveryId: seeded.deliveryId, customerId });
    const { resolver } = makeResolver({
      at: new Date("2027-04-12T18:30:00.000Z"),
      customerId,
      customerEmail: "eligible@example.com",
      registrations: [makeRegistration()],
    });

    await buildBookingService(resolver).confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-waitlist-requote-expired",
      requestHash: hashConfirmRequest(),
    });

    expect(operations).toContain("getQuote");
    expect(bookingRepo.bookings[0]?.quoteSnapshot).toMatchObject({
      platformFeePercent: 10,
      platformFeeAmount: 15,
      gstAmount: 29.7,
      customerPayableAmount: 194.7,
    });
  });

  it("does not reprice a valid frozen quote when customer later becomes eligible", async () => {
    configureBookingExecuteMock();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: snapshotAtFee({
        feePercent: 10,
        quotedAt: new Date().toISOString(),
      }),
    });
    await seedPaidPayment({
      paymentRepo,
      deliveryId: seeded.deliveryId,
      customerId,
      amount: 194.7,
    });
    const { resolver } = makeResolver({
      at: new Date("2027-02-15T00:00:00.000Z"),
      customerId,
      customerEmail: "eligible@example.com",
      registrations: [makeRegistration()],
    });

    await buildBookingService(resolver).confirm({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-frozen-quote",
      requestHash: hashConfirmRequest(),
    });

    expect(operations).not.toContain("getQuote");
    expect(bookingRepo.bookings[0]?.quoteSnapshot).toMatchObject({
      platformFeePercent: 10,
      platformFeeAmount: 15,
      gstAmount: 29.7,
      customerPayableAmount: 194.7,
    });
  });

  it("payment after promotion end uses the frozen promo snapshot and refunds use recorded amount", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-05-01T00:00:00.000Z"));
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: snapshotAtFee({
        feePercent: 5,
        quotedAt: new Date("2027-02-15T00:00:00.000Z").toISOString(),
      }),
    });
    const paymentService = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );

    const created = await paymentService.createPaymentForDelivery({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: "req-frozen-payment",
      requestHash: "hash-frozen",
    });

    expect(created.data.payment.amount).toBe(185.85);
    expect(paymentRepo.payments.get(created.data.payment.id)?.amount).toBe(185.85);

    await expect(
      paymentService.requestRefund({
        paymentId: created.data.payment.id,
        amount: 194.7,
        idempotencyKey: "refund-over-promo",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.REFUND_EXCEEDS_PAID });

    const refund = await paymentService.requestRefund({
      paymentId: created.data.payment.id,
      amount: 185.85,
      idempotencyKey: "refund-full-promo",
    });
    expect(refund.status).toBe("SUCCESS");
    expect(paymentRepo.payments.get(created.data.payment.id)).toMatchObject({
      status: "REFUNDED",
      refundedAmount: 185.85,
    });
  });
});
