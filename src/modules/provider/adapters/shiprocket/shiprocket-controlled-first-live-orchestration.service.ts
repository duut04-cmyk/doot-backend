import type { UserRole } from "@prisma/client";
import type { IBookingRepository } from "../../../booking/booking.repository.js";
import {
  deliveryRepository,
  toDeliveryDetailDto,
  type IDeliveryRepository,
} from "../../../delivery/delivery.repository.js";
import { enrichQuoteSnapshotWithCustomerPricing } from "../../../pricing/customer-delivery-pricing.js";
import { outcomeToCreateEvaluationInput } from "../../../orchestration/orchestration.evaluation-input.js";
import { ORCHESTRATION_RETRYABLE_STATUSES } from "../../../orchestration/orchestration.constants.js";
import type { IOrchestrationRepository } from "../../../orchestration/orchestration.repository.js";
import { OrchestrationProviderEvaluationService } from "../../../orchestration/orchestration.provider-evaluation.js";
import { toCancellationPolicySnapshot } from "../../../provider/contracts/cancellation-policy.js";
import type { IProviderRepository } from "../../../provider/provider.repository.js";
import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import { evaluateControlledTestEligibility } from "./shiprocket-controlled-test-eligibility.js";
import {
  SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_MARKER,
  SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON,
} from "./shiprocket-controlled-first-live.constants.js";
import { assertControlledFirstLiveBookingSafe } from "./shiprocket-controlled-first-live-booking-safety.js";
import {
  deliveryMatchesFirstLiveFixture,
  providerMetadataMatchesFirstLiveRoute,
  assertShiprocketProviderForControlledFirstLive,
} from "./shiprocket-controlled-first-live.fixture-match.js";
import {
  assertControlledFirstLiveOrchestrationConfirmation,
  assertControlledFirstLiveOrchestrationEnabled,
} from "./shiprocket-controlled-first-live.guards.js";
import { assertControlledFirstLiveApprovedDatabase } from "./shiprocket-controlled-first-live-database-guard.js";
import { ShiprocketControlledFirstLiveOrchestrationError } from "./shiprocket-controlled-first-live-orchestration.errors.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";
import {
  RuntimeSettingsService,
  runtimeSettingsService,
} from "../../../runtime-settings/runtime-settings.service.js";

export type ShiprocketControlledFirstLiveOrchestrationInput = {
  deliveryId: string;
  userId: string;
  role: UserRole;
  requestId: string;
  confirmControlledOrchestration?: string;
  dryRun: boolean;
  /** Local fixture/config validation only — no Shiprocket HTTP or DB writes. */
  validateOnly?: boolean;
  testHints?: AdapterExecutionContext["testHints"];
};

export type ShiprocketControlledFirstLiveOrchestrationResult = {
  ok: boolean;
  dryRun: boolean;
  deliveryId: string;
  deliveryStatus: string | null;
  productionEligible: boolean;
  controlledBookable: boolean;
  warnings: string[];
  orchestrationRequestId?: string;
  selectedOptionId?: string;
  evaluationStatus?: string;
  providerQuoteId?: string | null;
  courierIdPresent: boolean;
};

export class ShiprocketControlledFirstLiveOrchestrationService {
  constructor(
    private readonly deliveryRepo: IDeliveryRepository = deliveryRepository,
    private readonly orchestrationRepo: IOrchestrationRepository,
    private readonly providerRepo: IProviderRepository,
    private readonly bookingRepo: IBookingRepository,
    private readonly evaluator: OrchestrationProviderEvaluationService = new OrchestrationProviderEvaluationService(),
    private readonly runtimeSettings: RuntimeSettingsService = runtimeSettingsService,
  ) {}

  async prepare(
    input: ShiprocketControlledFirstLiveOrchestrationInput,
  ): Promise<ShiprocketControlledFirstLiveOrchestrationResult> {
    assertControlledFirstLiveApprovedDatabase();
    if (!input.dryRun) {
      assertControlledFirstLiveOrchestrationEnabled();
      assertControlledFirstLiveOrchestrationConfirmation({
        confirmPhrase: input.confirmControlledOrchestration,
      });
    }

    const record = await this.deliveryRepo.findById(input.deliveryId);
    if (!record) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Delivery not found.",
        "DELIVERY_NOT_FOUND",
      );
    }

    const delivery = toDeliveryDetailDto(record);
    const fixtureMatch = deliveryMatchesFirstLiveFixture(delivery);
    if (!fixtureMatch.ok) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        fixtureMatch.reasons.join(" "),
        "FIXTURE_MISMATCH",
      );
    }

    if (!ORCHESTRATION_RETRYABLE_STATUSES.includes(delivery.status)) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        `Delivery must be CREATED or FAILED for controlled orchestration (current: ${delivery.status}).`,
        "DELIVERY_STATUS_INVALID",
      );
    }

    await assertControlledFirstLiveBookingSafe(input.deliveryId, this.bookingRepo);

    if (input.validateOnly) {
      return {
        ok: true,
        dryRun: true,
        deliveryId: delivery.id,
        deliveryStatus: delivery.status,
        productionEligible: false,
        controlledBookable: false,
        warnings: [
          "validate-only: fixture and configuration checks passed; no live Shiprocket quote or DB writes.",
        ],
        courierIdPresent: false,
      };
    }

    const providers = (await this.providerRepo.listProviders()).filter(
      (p) => p.code === SHIPROCKET_PROVIDER_CODE && p.enabled,
    );
    if (providers.length !== 1) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Exactly one enabled SHIPROCKET provider row is required.",
        "PROVIDER_AMBIGUOUS",
      );
    }
    const shiprocket = providers[0]!;

    const rawOutcome = await this.evaluator.evaluateProvider({
      provider: shiprocket,
      delivery,
      requestId: input.requestId,
      testHints: input.testHints,
    });
    const outcome = Array.isArray(rawOutcome) ? rawOutcome[0]! : rawOutcome;
    if (!outcome) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Shiprocket evaluation did not return an outcome.",
        "EVALUATION_MISSING",
      );
    }

    assertShiprocketProviderForControlledFirstLive(outcome.signals.providerCode);

    if (outcome.status === "SKIPPED" || outcome.status === "ERROR") {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        outcome.status === "SKIPPED"
          ? `Shiprocket quote evaluation was skipped (${outcome.errorCategory ?? "EVALUATION_SKIPPED"}).`
          : `Shiprocket quote evaluation failed (${outcome.errorCategory ?? "EVALUATION_ERROR"}).`,
        outcome.errorCategory ?? "EVALUATION_NOT_READY",
      );
    }

    const productionOutcome = outcome;
    const controlled = evaluateControlledTestEligibility({
      outcome: productionOutcome,
    });

    const routeMeta = providerMetadataMatchesFirstLiveRoute(
      outcome.signals.providerMetadata,
    );
    if (!routeMeta.ok) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        routeMeta.reasons.join(" "),
        "ROUTE_METADATA_MISMATCH",
      );
    }

    if (!controlled.quoteSuccessful || !controlled.serviceable) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Shiprocket quote must be serviceable and successful for controlled first-live.",
        "QUOTE_NOT_READY",
      );
    }

    if (!controlled.bookableUnderConfiguredPolicy) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Controlled policy does not permit this quote (check AWB courier policy).",
        "CONTROLLED_POLICY_BLOCKED",
      );
    }

    if (productionOutcome.status === "ELIGIBLE") {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Controlled path is only for production-INELIGIBLE Quick quotes; use normal orchestration.",
        "USE_NORMAL_ORCHESTRATION",
      );
    }

    if (!controlled.allowsDefaultCourierAssign) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Missing courier id is not permitted without ALLOW_PROVIDER_DEFAULT_ASSIGN.",
        "COURIER_ASSIGNMENT_BLOCKED",
      );
    }

    const baseResult: ShiprocketControlledFirstLiveOrchestrationResult = {
      ok: true,
      dryRun: input.dryRun,
      deliveryId: delivery.id,
      deliveryStatus: delivery.status,
      productionEligible: false,
      controlledBookable: controlled.bookableUnderConfiguredPolicy,
      warnings: [...controlled.warnings],
      evaluationStatus: productionOutcome.status,
      providerQuoteId: productionOutcome.signals.quote?.providerQuoteId ?? null,
      courierIdPresent: controlled.hasValidCourierAssignmentId,
    };

    if (input.dryRun) {
      return baseResult;
    }

    const attemptNumber = await this.orchestrationRepo.getNextAttemptNumber(
      input.deliveryId,
    );

    const platformServiceFeePercent =
      await this.runtimeSettings.getPlatformServiceFeePercent();

    const quote = productionOutcome.signals.quote;
    if (!quote?.available || !quote.amount) {
      throw new ShiprocketControlledFirstLiveOrchestrationError(
        "Quote amount missing after evaluation.",
        "QUOTE_INVALID",
      );
    }
    const quotedAmount = quote.amount;

    return this.deliveryRepo.withTransaction(async (tx) => {
      const transitioned = await this.deliveryRepo.transitionStatus(
        {
          deliveryId: input.deliveryId,
          expectedFromStatuses: ["CREATED", "FAILED"],
          toStatus: "ORCHESTRATING",
          source: "ORCHESTRATION",
          reason: "Controlled Shiprocket first-live orchestration started",
          metadata: {
            attemptNumber,
            [SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_MARKER]: true,
          },
        },
        tx,
      );
      if (!transitioned) {
        throw new ShiprocketControlledFirstLiveOrchestrationError(
          "Delivery state changed before controlled orchestration could start.",
          "DELIVERY_STATE_CONFLICT",
        );
      }

      const request = await this.orchestrationRepo.createRequest(
        {
          deliveryId: input.deliveryId,
          requestedByUserId: input.userId,
          attemptNumber,
        },
        tx,
      );

      const evaluationInput = outcomeToCreateEvaluationInput(
        request.id,
        productionOutcome,
      );
      evaluationInput.warnings = [...evaluationInput.warnings, ...controlled.warnings];
      const [persistedEvaluation] = await this.orchestrationRepo.createEvaluations(
        [evaluationInput],
        tx,
      );
      if (!persistedEvaluation) {
        throw new ShiprocketControlledFirstLiveOrchestrationError(
          "Failed to persist Shiprocket evaluation.",
          "PERSIST_FAILED",
        );
      }

      const providerMetadata =
        productionOutcome.signals.providerMetadata ?? outcome.signals.providerMetadata;

      const selectedOption = await this.orchestrationRepo.createSelectedOption(
        {
          orchestrationRequestId: request.id,
          evaluationId: persistedEvaluation.id,
          providerId: persistedEvaluation.providerId,
          providerServiceId: persistedEvaluation.providerServiceId,
          providerCode: persistedEvaluation.providerCode,
          providerServiceCode: persistedEvaluation.providerServiceCode,
          score: 0,
          scoreBreakdown: {
            price: quotedAmount.amount,
            eta: quote.estimatedDeliveryMinutes ?? null,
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
              amount: quotedAmount.amount,
              currency: quotedAmount.currency,
              providerQuoteId: quote.providerQuoteId ?? null,
              providerMetadata,
            },
            platformServiceFeePercent,
          ),
          availabilitySnapshot: productionOutcome.signals.availability
            ? {
                known: productionOutcome.signals.availability.known,
                available: productionOutcome.signals.availability.available,
                availableDriverCount:
                  productionOutcome.signals.availability.availableDriverCount,
              }
            : null,
          etaSnapshot:
            quote.estimatedDeliveryMinutes != null
              ? { estimatedDeliveryMinutes: quote.estimatedDeliveryMinutes }
              : null,
          cancellationPolicySnapshot: productionOutcome.signals.cancellationPolicy
            ? toCancellationPolicySnapshot(productionOutcome.signals.cancellationPolicy)
            : null,
        },
        tx,
      );

      await this.orchestrationRepo.completeRequest(
        {
          requestId: request.id,
          status: "COMPLETED",
          failureReason: null,
        },
        tx,
      );

      await this.deliveryRepo.transitionStatus(
        {
          deliveryId: input.deliveryId,
          expectedFromStatuses: ["ORCHESTRATING"],
          toStatus: "OPTION_READY",
          source: "ORCHESTRATION",
          reason: "Controlled first-live orchestration with Shiprocket selected",
          metadata: {
            [SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_MARKER]: true,
            productionEligible: false,
          },
        },
        tx,
      );

      return {
        ...baseResult,
        dryRun: false,
        deliveryStatus: "OPTION_READY",
        orchestrationRequestId: request.id,
        selectedOptionId: selectedOption.id,
      };
    });
  }
}
