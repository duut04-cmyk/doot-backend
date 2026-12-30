import { randomUUID } from "node:crypto";
import { storedPhone } from "./phone-test-helpers.js";
import type { InMemoryDeliveryRepository } from "./in-memory-delivery-repository.js";
import type { InMemoryOrchestrationRepository } from "./in-memory-orchestration-repository.js";
import type { InMemoryProviderRepository } from "./in-memory-provider-repository.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";
import { SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON } from "../../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.constants.js";
import {
  DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
  enrichQuoteSnapshotWithCustomerPricing,
} from "../../src/modules/pricing/customer-delivery-pricing.js";
import { defaultCancellationPolicySnapshot } from "./cancellation-policy-test-helpers.js";
import { seedOrchestrationMockProvider } from "./provider-adapter-test-helpers.js";

const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;

export async function seedControlledFirstLiveOptionReadyDelivery(input: {
  deliveryRepo: InMemoryDeliveryRepository;
  orchestrationRepo: InMemoryOrchestrationRepository;
  providerRepo: InMemoryProviderRepository;
  customerId: string;
}) {
  const providerId = await seedOrchestrationMockProvider(input.providerRepo, {
    code: "SHIPROCKET",
    priority: 1,
    environment: "LIVE",
  });
  const provider = await input.providerRepo.findById(providerId);
  const service = provider?.services[0];

  const reference = await input.deliveryRepo.nextReference();
  const delivery = await input.deliveryRepo.createDelivery({
    customerId: input.customerId,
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

  await input.deliveryRepo.transitionStatus({
    deliveryId: delivery.id,
    expectedFromStatuses: ["CREATED"],
    toStatus: "ORCHESTRATING",
    source: "ORCHESTRATION",
    reason: "test",
  });
  await input.deliveryRepo.transitionStatus({
    deliveryId: delivery.id,
    expectedFromStatuses: ["ORCHESTRATING"],
    toStatus: "OPTION_READY",
    source: "ORCHESTRATION",
    reason: "test",
  });

  const request = await input.orchestrationRepo.createRequest({
    deliveryId: delivery.id,
    requestedByUserId: input.customerId,
    attemptNumber: 1,
  });
  await input.orchestrationRepo.completeRequest({
    requestId: request.id,
    status: "COMPLETED",
  });

  const evaluation = await input.orchestrationRepo.createEvaluations([
    {
      orchestrationRequestId: request.id,
      providerId,
      providerServiceId: service?.id ?? null,
      providerCode: "SHIPROCKET",
      providerServiceCode: service?.code ?? "SHIPROCKET_QUICK",
      status: "INELIGIBLE",
      serviceable: true,
      availabilityKnown: false,
      available: null,
      availableDriverCount: null,
      quoteAvailable: true,
      quoteAmount: 150,
      quoteCurrency: "INR",
      estimatedDeliveryAt: null,
      eligibilityReasons: [],
      exclusionReasons: ["missing_courier_id"],
      warnings: [],
      score: null,
      scoreBreakdown: null,
      normalizedResult: null,
      providerMetadata: {
        shiprocketPickupPostcode: route.pickup.postalCode,
        shiprocketDeliveryPostcode: route.drop.postalCode,
      },
      errorCategory: null,
    },
  ]);

  const selectedOption = await input.orchestrationRepo.createSelectedOption({
    orchestrationRequestId: request.id,
    evaluationId: evaluation[0]!.id,
    providerId,
    providerServiceId: service?.id ?? null,
    providerCode: "SHIPROCKET",
    providerServiceCode: service?.code ?? "SHIPROCKET_QUICK",
    score: 0,
    scoreBreakdown: {
      price: 150,
      eta: null,
      availability: null,
      providerPriority: null,
      serviceQuality: null,
      applicableWeightSum: 0,
      rawWeightedScore: 0,
    },
    selectionReason: SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON,
    controlledFirstLiveSelection: true,
    quoteSnapshot: enrichQuoteSnapshotWithCustomerPricing(
      {
        amount: 150,
        currency: "INR",
        providerQuoteId: "ctrl-q1",
        quotedAt: new Date().toISOString(),
        providerMetadata: {
          shiprocketPickupPostcode: route.pickup.postalCode,
          shiprocketDeliveryPostcode: route.drop.postalCode,
        },
      },
      DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
    ),
    availabilitySnapshot: { known: false },
    etaSnapshot: null,
    cancellationPolicySnapshot: defaultCancellationPolicySnapshot(),
  });

  return {
    deliveryId: delivery.id,
    customerId: input.customerId,
    providerId,
    orchestrationRequestId: request.id,
    selectedOptionId: selectedOption.id,
  };
}

export function randomCustomerId() {
  return randomUUID();
}
