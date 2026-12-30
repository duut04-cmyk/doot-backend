import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXCLUSION_REASONS } from "../src/modules/orchestration/orchestration.constants.js";
import { buildProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.build-provider-evaluation-outcome.js";
import { shiprocketPhase1CancellationPolicy } from "../src/modules/provider/adapters/shiprocket/shiprocket.constants.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";
import { ShiprocketControlledFirstLiveOrchestrationService } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-orchestration.service.js";
import { SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.js";
import { buildScorableEligibleEvaluations } from "../src/modules/orchestration/orchestration.winner-selection.js";
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { storedPhone } from "./helpers/phone-test-helpers.js";
import { seedOrchestrationMockProvider } from "./helpers/provider-adapter-test-helpers.js";
import { createTestRuntimeSettingsService } from "./helpers/test-runtime-settings.js";
import type { ProviderEvaluationOutcome } from "../src/modules/orchestration/orchestration.types.js";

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

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      NODE_ENV: "development",
      SHIPROCKET_ENABLED: true,
      SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED: true,
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    },
  };
});

function quickIneligibleOutcome(providerId: string): ProviderEvaluationOutcome {
  return buildProviderEvaluationOutcome({
    providerId,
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
      shiprocketPickupPostcode: "160071",
      shiprocketDeliveryPostcode: "160022",
      shiprocketBillingEmail: "billing@example.test",
    },
  });
}

describe("Shiprocket controlled first-live orchestration", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let providerRepo: InMemoryProviderRepository;
  let bookingRepo: InMemoryBookingRepository;
  let providerId: string;
  let customerId: string;
  let evaluateMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    deliveryRepo = new InMemoryDeliveryRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    providerRepo = new InMemoryProviderRepository();
    bookingRepo = new InMemoryBookingRepository();
    customerId = randomUUID();
    providerId = await seedOrchestrationMockProvider(providerRepo, {
      code: "SHIPROCKET",
      environment: "LIVE",
    });
    evaluateMock = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function seedFixtureDelivery(status: "CREATED" | "FAILED" = "CREATED") {
    const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
    const reference = await deliveryRepo.nextReference();
    const delivery = await deliveryRepo.createDelivery({
      customerId,
      reference,
      pickup: {
        addressText: route.pickup.addressText,
        contactName: "Pickup",
        ...storedPhone("+91", "9888877776"),
        instructions: null,
        latitude: route.pickup.latitude,
        longitude: route.pickup.longitude,
      },
      drop: {
        addressText: route.drop.addressText,
        contactName: "Drop",
        ...storedPhone("+91", "9811122233"),
        instructions: null,
        latitude: route.drop.latitude,
        longitude: route.drop.longitude,
      },
      package: {
        packageType: route.parcel.packageType,
        description: null,
        weightKg: route.parcel.weightKg,
        lengthCm: route.parcel.lengthCm,
        widthCm: route.parcel.widthCm,
        heightCm: route.parcel.heightCm,
        sizeTier: "SMALL",
        quantity: route.parcel.quantity,
        photos: [],
      },
      requirements: [],
      specialInstructions: null,
      schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
      compliance: { accepted: true, acceptedAt: new Date() },
    });
    if (status === "FAILED") {
      await deliveryRepo.transitionStatus({
        deliveryId: delivery.id,
        expectedFromStatuses: ["CREATED"],
        toStatus: "FAILED",
        source: "ORCHESTRATION",
        reason: "prior fail",
      });
    }
    return delivery;
  }

  function buildService() {
    return new ShiprocketControlledFirstLiveOrchestrationService(
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      bookingRepo,
      { evaluateProvider: evaluateMock } as never,
      createTestRuntimeSettingsService(),
    );
  }

  it("keeps normal winner selection ignoring INELIGIBLE Quick without courier id", () => {
    const outcome = quickIneligibleOutcome(providerId);
    expect(outcome.status).toBe("INELIGIBLE");
    expect(outcome.exclusionReasons).toContain(
      EXCLUSION_REASONS.SHIPROCKET_COURIER_ID_UNAVAILABLE,
    );
    const scorable = buildScorableEligibleEvaluations([outcome], () => 1);
    expect(scorable).toHaveLength(0);
  });

  it("dry-run validates controlled eligibility without persisting orchestration", async () => {
    evaluateMock.mockResolvedValue(quickIneligibleOutcome(providerId));
    const delivery = await seedFixtureDelivery();
    const result = await buildService().prepare({
      deliveryId: delivery.id,
      userId: customerId,
      role: "ADMIN",
      requestId: "dry-1",
      dryRun: true,
    });
    expect(result.ok).toBe(true);
    expect(result.productionEligible).toBe(false);
    expect(result.controlledBookable).toBe(true);
    expect(result.courierIdPresent).toBe(false);
    const status = await deliveryRepo.findById(delivery.id);
    expect(status?.status).toBe("CREATED");
  });

  it("rejects execute without controlled orchestration confirmation", async () => {
    evaluateMock.mockResolvedValue(quickIneligibleOutcome(providerId));
    const delivery = await seedFixtureDelivery();
    await expect(
      buildService().prepare({
        deliveryId: delivery.id,
        userId: customerId,
        role: "ADMIN",
        requestId: "exec-no-confirm",
        dryRun: false,
      }),
    ).rejects.toThrow(/confirm-controlled-orchestration/);
  });

  it("persists OPTION_READY with INELIGIBLE evaluation when gates pass", async () => {
    evaluateMock.mockResolvedValue(quickIneligibleOutcome(providerId));
    const delivery = await seedFixtureDelivery();
    const result = await buildService().prepare({
      deliveryId: delivery.id,
      userId: customerId,
      role: "ADMIN",
      requestId: "exec-1",
      dryRun: false,
      confirmControlledOrchestration:
        SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE,
    });
    expect(result.deliveryStatus).toBe("OPTION_READY");
    expect(result.evaluationStatus).toBe("INELIGIBLE");
    const completed = await orchestrationRepo.findLatestCompletedByDeliveryId(
      delivery.id,
    );
    expect(completed?.selectedOption?.providerCode).toBe("SHIPROCKET");
    expect(completed?.selectedOption?.controlledFirstLiveSelection).toBe(true);
    expect(completed?.evaluations[0]?.status).toBe("INELIGIBLE");
  });

  it("validate-only skips Shiprocket evaluation", async () => {
    const delivery = await seedFixtureDelivery();
    const result = await buildService().prepare({
      deliveryId: delivery.id,
      userId: customerId,
      role: "ADMIN",
      requestId: "validate-only-1",
      dryRun: true,
      validateOnly: true,
    });
    expect(result.ok).toBe(true);
    expect(result.warnings.some((w) => w.includes("validate-only"))).toBe(true);
    expect(evaluateMock).not.toHaveBeenCalled();
  });

  it("surfaces skipped evaluation instead of route postcode mismatch", async () => {
    evaluateMock.mockResolvedValue({
      ...quickIneligibleOutcome(providerId),
      status: "SKIPPED",
      errorCategory: "PROVIDER_ADAPTER_NOT_AVAILABLE",
      signals: {
        ...quickIneligibleOutcome(providerId).signals,
        providerMetadata: {},
      },
    });
    const delivery = await seedFixtureDelivery();
    await expect(
      buildService().prepare({
        deliveryId: delivery.id,
        userId: customerId,
        role: "ADMIN",
        requestId: "skipped",
        dryRun: true,
      }),
    ).rejects.toMatchObject({
      code: "PROVIDER_ADAPTER_NOT_AVAILABLE",
    });
  });

  it("rejects non-SHIPROCKET evaluation outcome", async () => {
    evaluateMock.mockResolvedValue(
      buildProviderEvaluationOutcome({
        ...quickIneligibleOutcome(providerId).signals,
        providerCode: "MOCK",
        providerId: randomUUID(),
      }),
    );
    const delivery = await seedFixtureDelivery();
    await expect(
      buildService().prepare({
        deliveryId: delivery.id,
        userId: customerId,
        role: "ADMIN",
        requestId: "mock",
        dryRun: true,
      }),
    ).rejects.toThrow(/SHIPROCKET/);
  });
});
