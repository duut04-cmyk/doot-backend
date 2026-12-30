import { Prisma, type UserRole } from "@prisma/client";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import {
  deliveryRepository,
  toDeliveryDetailDto,
  type IDeliveryRepository,
} from "../delivery/delivery.repository.js";
import {
  toBookingRequest,
  toQuoteRequest,
} from "../provider/adapters/delivery-provider.mapper.js";
import {
  ProviderAdapterExecutor,
  providerAdapterExecutor,
} from "../provider/adapters/provider-adapter-executor.js";
import type { AdapterExecutionContext } from "../provider/adapters/provider-adapter.types.js";
import {
  providerRepository,
  type IProviderRepository,
} from "../provider/provider.repository.js";
import {
  orchestrationRepository,
  type IOrchestrationRepository,
} from "../orchestration/orchestration.repository.js";
import { buildBookingCorrelationReference } from "./booking.constants.js";
import {
  isProviderBookingEligible,
  providerSupportsQuote,
  validateSelectedService,
} from "./booking.eligibility.js";
import { mapBookingGetResponse, mapConfirmResponse } from "./booking.mapper.js";
import {
  classifyBookingExecutionError,
  providerBookingMetadataReconciled,
  resolveNormalizedBookingResult,
} from "./booking.provider-outcome.js";
import {
  mergeProviderMetadataIntoQuoteSnapshot,
  resolveShiprocketProviderMetadata,
} from "./booking.quote-snapshot.js";
import {
  appendProviderCostAudit,
  applyProviderCostGate,
} from "./booking.provider-cost.js";
import { recordProviderCostAbsorptionLedger } from "./booking.provider-cost-ledger.js";
import { decimalToInrNumber } from "../provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import type { ProviderCostSource } from "../provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import { enrichShiprocketUnknownBookingOutcome } from "./booking.shiprocket-recovery.js";
import { hasMaterialCancellationPolicyChange } from "./booking.policy-freshness.js";
import {
  hasMaterialPriceChange,
  isQuoteStale,
  resolveQuoteTimestamp,
} from "./booking.quote-freshness.js";
import type { CancellationPolicySnapshot } from "../provider/contracts/cancellation-policy.js";
import { providerAdapterRegistry } from "../provider/adapters/provider-adapter-registry.js";
import { bookingRepository, type IBookingRepository } from "./booking.repository.js";
import { enrichQuoteSnapshotWithCustomerPricing } from "../pricing/customer-delivery-pricing.js";
import type { QuoteSnapshot } from "./booking.types.js";
import {
  paymentRepository,
  type IPaymentRepository,
} from "../payment/payment.repository.js";
import {
  runtimeSettingsService,
  type RuntimeSettingsService,
} from "../runtime-settings/runtime-settings.service.js";
import {
  waitlistPricingPolicyResolver,
  type WaitlistPricingPolicyResolver,
} from "../waitlist/waitlist.pricing-policy.resolver.js";
import type { ControlledFirstLiveOperatorAuthorization } from "../provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.js";
import {
  assertControlledFirstLiveOperatorBookingAllowed,
  isControlledFirstLiveOperatorAuthorization,
  rejectCustomerControlledFirstLiveAccess,
} from "../provider/adapters/shiprocket/shiprocket-controlled-first-live-operator-auth.js";
import { isControlledFirstLiveOrchestrationOption } from "../provider/adapters/shiprocket/shiprocket-controlled-first-live.selection.js";

const CONFIRMABLE_STATUSES = new Set(["OPTION_READY"]);
const TERMINAL_BOOKING_STATUSES = new Set([
  "BOOKED",
  "FAILED",
  "UNKNOWN",
  "HOLD",
  "PENDING_COST",
]);

export class BookingService {
  constructor(
    private readonly deliveryRepo: IDeliveryRepository = deliveryRepository,
    private readonly providerRepo: IProviderRepository = providerRepository,
    private readonly orchestrationRepo: IOrchestrationRepository = orchestrationRepository,
    private readonly bookingRepo: IBookingRepository = bookingRepository,
    private readonly adapterExecutor: ProviderAdapterExecutor = providerAdapterExecutor,
    private readonly paymentRepo: IPaymentRepository = paymentRepository,
    private readonly runtimeSettings: RuntimeSettingsService = runtimeSettingsService,
    private readonly waitlistPricing: WaitlistPricingPolicyResolver = waitlistPricingPolicyResolver,
  ) {}

  async confirm(input: {
    deliveryId: string;
    userId: string;
    role: UserRole;
    requestId: string;
    idempotencyKey?: string;
    requestHash: string;
    testHints?: AdapterExecutionContext["testHints"];
    controlledFirstLiveOperatorAuthorization?: ControlledFirstLiveOperatorAuthorization;
  }) {
    if (
      input.controlledFirstLiveOperatorAuthorization !== undefined &&
      !isControlledFirstLiveOperatorAuthorization(
        input.controlledFirstLiveOperatorAuthorization,
        { deliveryId: input.deliveryId, operation: "booking" },
      )
    ) {
      throw new AppError("Invalid operator authorization context.", {
        statusCode: 403,
        code: ErrorCodes.FORBIDDEN,
      });
    }

    if (input.idempotencyKey) {
      const existing = await this.bookingRepo.findConfirmIdempotency(
        input.userId,
        input.idempotencyKey,
      );
      if (existing) {
        if (existing.requestHash !== input.requestHash) {
          throw new AppError("Idempotency key reused with a different request.", {
            statusCode: 409,
            code: ErrorCodes.IDEMPOTENCY_CONFLICT,
          });
        }
        if (existing.deliveryId !== input.deliveryId) {
          throw new AppError("Idempotency key reused with a different request.", {
            statusCode: 409,
            code: ErrorCodes.IDEMPOTENCY_CONFLICT,
          });
        }
        return { success: true as const, data: existing.responsePayload };
      }
    }

    const deliveryRecord = await this.loadAuthorizedDelivery(
      input.deliveryId,
      input.userId,
      input.role,
    );
    const delivery = toDeliveryDetailDto(deliveryRecord);

    const orchestrationForGate =
      await this.orchestrationRepo.findLatestCompletedByDeliveryId(input.deliveryId);
    const selectedOptionForGate = orchestrationForGate?.selectedOption;
    if (
      selectedOptionForGate &&
      isControlledFirstLiveOrchestrationOption(selectedOptionForGate)
    ) {
      if (
        !isControlledFirstLiveOperatorAuthorization(
          input.controlledFirstLiveOperatorAuthorization,
          { deliveryId: input.deliveryId, operation: "booking" },
        )
      ) {
        rejectCustomerControlledFirstLiveAccess("booking");
      }
      assertControlledFirstLiveOperatorBookingAllowed({
        delivery,
        selectedOption: selectedOptionForGate,
        operatorAuthorization: input.controlledFirstLiveOperatorAuthorization!,
      });
    }

    const existingBooked = await this.bookingRepo.findLatestBookedByDeliveryId(
      input.deliveryId,
    );
    if (delivery.status === "BOOKED" || existingBooked) {
      const booking =
        existingBooked ??
        (await this.bookingRepo.findLatestBookedByDeliveryId(input.deliveryId));
      if (!booking) {
        throw new AppError("Booking not found.", {
          statusCode: 404,
          code: ErrorCodes.BOOKING_NOT_FOUND,
        });
      }
      const response = mapConfirmResponse(input.role, delivery, booking);
      await this.persistIdempotencyIfNeeded(input, response);
      return { success: true as const, data: response };
    }

    const latestBooking = await this.bookingRepo.findLatestByDeliveryId(
      input.deliveryId,
    );
    if (latestBooking?.status === "UNKNOWN") {
      const reconciled = await this.tryReconcileUnknownBooking({
        deliveryId: input.deliveryId,
        booking: latestBooking,
        delivery,
        role: input.role,
        userId: input.userId,
        requestId: input.requestId,
        testHints: input.testHints,
      });
      if (reconciled) {
        const refreshedDelivery = await this.deliveryRepo.findById(input.deliveryId);
        const response = mapConfirmResponse(
          input.role,
          {
            id: delivery.id,
            reference: delivery.reference,
            status: refreshedDelivery?.status ?? delivery.status,
          },
          reconciled,
        );
        await this.persistIdempotencyIfNeeded(input, response);
        return { success: true as const, data: response };
      }
      throw new AppError(
        "Booking outcome is unknown. Reconciliation is required before retrying.",
        {
          statusCode: 409,
          code: ErrorCodes.PROVIDER_BOOKING_RECONCILIATION_REQUIRED,
        },
      );
    }

    const activeBooking = await this.bookingRepo.findActiveByDeliveryId(
      input.deliveryId,
    );
    if (activeBooking || delivery.status === "BOOKING") {
      throw new AppError("Booking is already in progress.", {
        statusCode: 409,
        code: ErrorCodes.BOOKING_IN_PROGRESS,
      });
    }

    if (!CONFIRMABLE_STATUSES.has(delivery.status)) {
      throw new AppError("Delivery is not ready for booking confirmation.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      });
    }

    const payment = await this.paymentRepo.findByDeliveryId(input.deliveryId);
    if (!payment || payment.status !== "PAID") {
      throw new AppError("Payment must be completed before booking confirmation.", {
        statusCode: 422,
        code: ErrorCodes.PAYMENT_REQUIRED,
      });
    }

    const orchestration = orchestrationForGate;
    const selectedOption = selectedOptionForGate;
    if (!orchestration || !selectedOption) {
      throw new AppError("No selected orchestration option found for delivery.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      });
    }

    if (orchestration.deliveryId !== input.deliveryId) {
      throw new AppError("Selected option does not belong to delivery.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      });
    }

    const provider = await this.providerRepo.findById(selectedOption.providerId);
    if (!provider) {
      throw new AppError("Selected provider is no longer available.", {
        statusCode: 422,
        code: ErrorCodes.PROVIDER_BOOKING_UNAVAILABLE,
      });
    }

    if (!isProviderBookingEligible(provider)) {
      throw new AppError("Selected provider is not eligible for booking.", {
        statusCode: 422,
        code: ErrorCodes.PROVIDER_BOOKING_UNAVAILABLE,
      });
    }

    const serviceValidation = validateSelectedService({
      provider,
      providerServiceId: selectedOption.providerServiceId,
      providerServiceCode: selectedOption.providerServiceCode,
    });
    if (!serviceValidation.valid) {
      throw new AppError("Selected provider service is no longer available.", {
        statusCode: 422,
        code: ErrorCodes.PROVIDER_BOOKING_UNAVAILABLE,
      });
    }

    let quoteSnapshot = selectedOption.quoteSnapshot as QuoteSnapshot;
    if (quoteSnapshot.amount == null || !quoteSnapshot.currency) {
      throw new AppError("Selected option quote snapshot is invalid.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      });
    }

    const quoteTimestamp = resolveQuoteTimestamp({
      quoteSnapshot,
      orchestrationCompletedAt: orchestration.completedAt,
      optionCreatedAt: selectedOption.createdAt,
    });

    const bookingPolicies = await this.runtimeSettings.getBookingPolicies();

    if (
      isQuoteStale(quoteTimestamp, bookingPolicies.quoteMaxAgeSeconds) &&
      providerSupportsQuote(provider)
    ) {
      const refreshed = await this.requote({
        delivery,
        providerCode: selectedOption.providerCode,
        serviceCode: serviceValidation.serviceCode,
        requestId: input.requestId,
        testHints: input.testHints,
      });
      if (!refreshed.available || refreshed.amount == null) {
        throw new AppError("Provider quote is no longer available.", {
          statusCode: 422,
          code: ErrorCodes.BOOKING_OPTION_STALE,
        });
      }
      if (
        hasMaterialPriceChange({
          originalAmount: quoteSnapshot.amount,
          newAmount: refreshed.amount.amount,
          tolerancePercent: bookingPolicies.priceTolerancePercent,
        })
      ) {
        throw new AppError(
          "The selected option price has changed. Re-orchestrate and confirm again.",
          {
            statusCode: 409,
            code: ErrorCodes.BOOKING_OPTION_CHANGED,
          },
        );
      }
      const regularPlatformServiceFeePercent =
        await this.runtimeSettings.getPlatformServiceFeePercent();
      const pricingPolicy = await this.waitlistPricing.resolveForCustomerId({
        customerId: deliveryRecord.customerId,
        regularPlatformFeePercent: regularPlatformServiceFeePercent,
      });
      quoteSnapshot = enrichQuoteSnapshotWithCustomerPricing(
        {
          amount: refreshed.amount.amount,
          currency: refreshed.amount.currency,
          providerQuoteId: refreshed.providerQuoteId,
          quotedAt: refreshed.quotedAt ?? new Date().toISOString(),
        },
        pricingPolicy.platformFeePercent,
      );
    }

    const policySnapshot =
      selectedOption.cancellationPolicySnapshot as CancellationPolicySnapshot | null;
    if (policySnapshot?.policyKnown) {
      const adapter = providerAdapterRegistry.resolve(selectedOption.providerCode);
      if (adapter?.supportsOperation("getCancellationPolicy")) {
        const refreshedPolicy = await this.adapterExecutor.execute({
          providerCode: selectedOption.providerCode,
          operation: "getCancellationPolicy",
          payload: {
            deliveryId: delivery.id,
            deliveryReference: delivery.reference,
            serviceCode: serviceValidation.serviceCode ?? undefined,
            providerQuoteId: quoteSnapshot.providerQuoteId ?? null,
          },
          requestId: input.requestId,
          requireReady: true,
          testHints: input.testHints,
        });
        if (
          hasMaterialCancellationPolicyChange({
            original: policySnapshot,
            refreshed: refreshedPolicy,
          })
        ) {
          logger.warn(
            {
              requestId: input.requestId,
              deliveryId: input.deliveryId,
              providerCode: selectedOption.providerCode,
            },
            "booking_cancellation_policy_changed",
          );
          throw new AppError(
            "The selected option cancellation policy has changed. Re-orchestrate and confirm again.",
            {
              statusCode: 409,
              code: ErrorCodes.BOOKING_OPTION_CHANGED,
            },
          );
        }
      }
    }

    const attemptNumber = await this.bookingRepo.getNextAttemptNumber(input.deliveryId);
    const correlationReference = buildBookingCorrelationReference(
      delivery.reference,
      attemptNumber,
    );

    const bookingAttempt = await this.deliveryRepo.withTransaction(async (tx) => {
      const transitioned = await this.deliveryRepo.transitionStatus(
        {
          deliveryId: input.deliveryId,
          expectedFromStatuses: ["OPTION_READY"],
          toStatus: "BOOKING",
          source: "BOOKING",
          reason: "Customer confirmed delivery option",
          metadata: {
            orchestrationOptionId: selectedOption.id,
            providerCode: selectedOption.providerCode,
            attemptNumber,
          },
        },
        tx,
      );
      if (!transitioned) {
        throw new AppError("Delivery state changed before booking could start.", {
          statusCode: 409,
          code: ErrorCodes.BOOKING_IN_PROGRESS,
        });
      }

      return this.bookingRepo.createBookingAttempt(
        {
          deliveryId: input.deliveryId,
          attemptNumber,
          orchestrationRequestId: orchestration.id,
          orchestrationOptionId: selectedOption.id,
          providerId: selectedOption.providerId,
          providerServiceId: serviceValidation.serviceId,
          providerCode: selectedOption.providerCode,
          providerServiceCode: serviceValidation.serviceCode,
          correlationReference,
          quotedAmount: quoteSnapshot.amount,
          quotedCurrency: quoteSnapshot.currency,
          providerQuoteId: quoteSnapshot.providerQuoteId ?? null,
          quoteSnapshot,
          requestId: input.requestId,
        },
        tx,
      );
    });

    logger.info(
      {
        requestId: input.requestId,
        deliveryId: input.deliveryId,
        bookingId: bookingAttempt.id,
        providerCode: selectedOption.providerCode,
        correlationReference,
      },
      "booking_started",
    );

    let resolved;
    try {
      const winnerEvaluation = orchestration.evaluations.find(
        (evaluation) => evaluation.id === selectedOption.evaluationId,
      );
      const bookingRequest = toBookingRequest(delivery, {
        serviceCode: serviceValidation.serviceCode ?? undefined,
        providerQuoteId: quoteSnapshot.providerQuoteId ?? null,
        idempotencyKey: correlationReference,
        providerMetadata:
          selectedOption.providerCode === "SHIPROCKET"
            ? resolveShiprocketProviderMetadata(
                quoteSnapshot,
                winnerEvaluation?.providerMetadata ?? null,
              )
            : undefined,
      });

      logger.info(
        {
          requestId: input.requestId,
          bookingId: bookingAttempt.id,
          providerCode: selectedOption.providerCode,
        },
        "booking_provider_called",
      );

      const adapterResult = await this.adapterExecutor.execute({
        providerCode: selectedOption.providerCode,
        operation: "createBooking",
        payload: bookingRequest,
        requestId: input.requestId,
        requireReady: true,
        testHints: input.testHints,
      });

      resolved = resolveNormalizedBookingResult(adapterResult);
    } catch (error) {
      resolved = classifyBookingExecutionError(error);
      resolved = enrichShiprocketUnknownBookingOutcome({
        providerCode: selectedOption.providerCode,
        deliveryReference: delivery.reference,
        resolved,
      });
    }

    const finalized = await this.finalizeBookingAttempt({
      deliveryId: input.deliveryId,
      booking: bookingAttempt,
      resolved,
      requestId: input.requestId,
    });

    const refreshedDelivery = await this.deliveryRepo.findById(input.deliveryId);
    const response = mapConfirmResponse(
      input.role,
      {
        id: delivery.id,
        reference: delivery.reference,
        status: refreshedDelivery?.status ?? delivery.status,
      },
      finalized,
    );

    await this.persistIdempotencyIfNeeded(input, response);

    if (finalized.status === "FAILED") {
      throw new AppError(finalized.failureMessage ?? "Provider booking failed.", {
        statusCode: 422,
        code:
          (finalized.failureCode as typeof ErrorCodes.BOOKING_FAILED | null) ??
          ErrorCodes.BOOKING_FAILED,
      });
    }

    if (finalized.status === "UNKNOWN") {
      throw new AppError(
        "Provider booking outcome is unknown. Reconciliation is required.",
        {
          statusCode: 503,
          code: ErrorCodes.BOOKING_UNKNOWN,
        },
      );
    }

    // PENDING_COST / HOLD return success without claiming delivery BOOKED.
    return { success: true as const, data: response };
  }

  async getBooking(input: { deliveryId: string; userId: string; role: UserRole }) {
    const deliveryRecord = await this.loadAuthorizedDelivery(
      input.deliveryId,
      input.userId,
      input.role,
    );
    const booking = await this.bookingRepo.findLatestByDeliveryId(input.deliveryId);
    if (!booking) {
      throw new AppError("Booking not found.", {
        statusCode: 404,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }

    return mapBookingGetResponse(
      input.role,
      {
        id: deliveryRecord.id,
        reference: deliveryRecord.reference,
        status: deliveryRecord.status,
      },
      booking,
    );
  }

  private async requote(input: {
    delivery: ReturnType<typeof toDeliveryDetailDto>;
    providerCode: string;
    serviceCode: string | null;
    requestId: string;
    testHints?: AdapterExecutionContext["testHints"];
  }) {
    const quoteRequest = toQuoteRequest(input.delivery, {
      serviceCode: input.serviceCode ?? undefined,
    });
    return this.adapterExecutor.execute({
      providerCode: input.providerCode,
      operation: "getQuote",
      payload: quoteRequest,
      requestId: input.requestId,
      requireReady: true,
      testHints: input.testHints,
    });
  }

  private async finalizeBookingAttempt(input: {
    deliveryId: string;
    booking: Awaited<ReturnType<IBookingRepository["createBookingAttempt"]>>;
    resolved: ReturnType<typeof resolveNormalizedBookingResult>;
    requestId: string;
  }) {
    const now = new Date();
    let status: "BOOKED" | "FAILED" | "UNKNOWN" | "PENDING_COST" | "HOLD" =
      input.resolved.outcome === "BOOKED"
        ? "BOOKED"
        : input.resolved.outcome === "UNKNOWN"
          ? "UNKNOWN"
          : "FAILED";

    let bookedAmount = input.resolved.bookedAmount;
    let bookedCurrency = input.resolved.bookedCurrency;
    let absorptionDecision = null as
      "PENDING_CHARGE" | "ABSORBED" | "HOLD" | "RECONCILED" | null;
    let providerCostVariance: number | null = null;
    let absorbedAmount: number | null = null;
    let providerCostSource: string | null = null;
    let providerCostVerifiedAt: Date | null = null;
    let holdReason: string | null = null;
    let providerCostAudit = null as ReturnType<typeof appendProviderCostAudit> | null;

    const quoteSnapshot = mergeProviderMetadataIntoQuoteSnapshot(
      input.booking.quoteSnapshot,
      input.resolved.metadata,
    );

    if (status === "BOOKED" && input.booking.providerCode === "SHIPROCKET") {
      const quoted = input.booking.quotedAmount ?? input.booking.quoteSnapshot.amount;
      const metaSource = input.resolved.metadata?.shiprocketProviderCostSource;
      const costSource =
        typeof metaSource === "string" ? (metaSource as ProviderCostSource) : null;
      const gate = applyProviderCostGate({
        quotedProviderCost: quoted,
        actualProviderCost: bookedAmount,
        costSource,
        now,
      });
      status = gate.bookingStatus;
      bookedAmount = gate.bookedAmount;
      bookedCurrency = gate.bookedCurrency;
      absorptionDecision = gate.absorption.decision;
      providerCostVariance = decimalToInrNumber(gate.absorption.variance);
      absorbedAmount = decimalToInrNumber(gate.absorption.absorptionAmount);
      providerCostSource = gate.absorption.costSource;
      providerCostVerifiedAt =
        gate.absorption.decision === "PENDING_CHARGE" ? null : now;
      holdReason = gate.absorption.holdReason;
      providerCostAudit = appendProviderCostAudit(null, gate.auditEntry);
    }

    const deliveryTargetStatus =
      status === "BOOKED" ? "BOOKED" : status === "FAILED" ? "FAILED" : "BOOKING";

    const eventReason =
      status === "BOOKED"
        ? "Provider booking confirmed"
        : status === "FAILED"
          ? "Provider booking failed"
          : status === "HOLD"
            ? "Provider cost exceeds absorption cap — operator review"
            : status === "PENDING_COST"
              ? "Provider freight pending reconciliation"
              : "Provider booking outcome unknown";

    const finalized = await this.deliveryRepo.withTransaction(async (tx) => {
      const booking = await this.bookingRepo.finalizeBooking(
        {
          bookingId: input.booking.id,
          status,
          providerOrderId: input.resolved.providerOrderId,
          providerReference: input.resolved.providerReference,
          providerStatus: input.resolved.providerStatus,
          bookedAmount,
          bookedCurrency,
          quoteSnapshot,
          unknownOutcome: status === "UNKNOWN",
          failureCode: input.resolved.failureCode,
          failureMessage: input.resolved.failureMessage,
          bookedAt: status === "BOOKED" ? (input.resolved.bookedAt ?? now) : null,
          failedAt: status === "FAILED" ? now : null,
          absorptionDecision,
          providerCostVariance,
          absorbedAmount,
          providerCostSource,
          providerCostVerifiedAt,
          holdReason,
          providerCostAudit,
        },
        tx,
      );

      if (deliveryTargetStatus !== "BOOKING") {
        await this.deliveryRepo.transitionStatus(
          {
            deliveryId: input.deliveryId,
            expectedFromStatuses: ["BOOKING"],
            toStatus: deliveryTargetStatus,
            source: "BOOKING",
            reason: eventReason,
            metadata: {
              bookingId: booking.id,
              providerCode: booking.providerCode,
              providerOrderId: booking.providerOrderId,
              failureCode: booking.failureCode,
              unknownOutcome: booking.unknownOutcome,
              absorptionDecision: booking.absorptionDecision,
            },
          },
          tx,
        );
      }

      return booking;
    });

    if (
      status === "BOOKED" &&
      absorptionDecision === "ABSORBED" &&
      absorbedAmount != null &&
      absorbedAmount > 0
    ) {
      const payment = await this.paymentRepo.findByDeliveryId(input.deliveryId);
      if (payment) {
        await recordProviderCostAbsorptionLedger({
          paymentRepo: this.paymentRepo,
          deliveryId: input.deliveryId,
          paymentId: payment.id,
          bookingId: finalized.id,
          absorbedAmount,
          isOperatorFinanceTest: payment.isOperatorFinanceTest,
          metadata: { source: providerCostSource },
        });
      }
    }

    logger.info(
      {
        requestId: input.requestId,
        deliveryId: input.deliveryId,
        bookingId: finalized.id,
        providerCode: finalized.providerCode,
        status: finalized.status,
        providerOrderId: finalized.providerOrderId,
        absorptionDecision: finalized.absorptionDecision,
      },
      status === "BOOKED"
        ? "booking_provider_succeeded"
        : status === "FAILED"
          ? "booking_provider_failed"
          : status === "HOLD"
            ? "booking_provider_cost_hold"
            : status === "PENDING_COST"
              ? "booking_provider_cost_pending"
              : "booking_provider_unknown",
    );

    return finalized;
  }

  private async tryReconcileUnknownBooking(input: {
    deliveryId: string;
    booking: Awaited<ReturnType<IBookingRepository["findLatestByDeliveryId"]>>;
    delivery: ReturnType<typeof toDeliveryDetailDto>;
    role: UserRole;
    userId: string;
    requestId: string;
    testHints?: AdapterExecutionContext["testHints"];
  }): Promise<Awaited<ReturnType<IBookingRepository["finalizeBooking"]>> | null> {
    const booking = input.booking;
    if (!booking || booking.status !== "UNKNOWN" || !booking.providerOrderId) {
      return null;
    }

    if (
      providerBookingMetadataReconciled(
        booking.quoteSnapshot.providerMetadata ?? undefined,
      )
    ) {
      const resolved = resolveNormalizedBookingResult({
        success: true,
        outcome: "BOOKED",
        providerBookingId: booking.providerOrderId,
        providerReference: booking.providerReference,
        status: booking.providerStatus ?? "CONFIRMED",
        bookedAt: new Date().toISOString(),
        estimatedPickupAt: null,
        estimatedDeliveryAt: null,
        trackingUrl: null,
        driver: null,
        service: null,
        reason: null,
        metadata: booking.quoteSnapshot.providerMetadata ?? undefined,
      });
      return this.finalizeBookingAttempt({
        deliveryId: input.deliveryId,
        booking,
        resolved,
        requestId: input.requestId,
      });
    }

    try {
      const adapterResult = await this.adapterExecutor.execute({
        providerCode: booking.providerCode,
        operation: "getBooking",
        payload: { providerBookingId: booking.providerOrderId },
        requestId: input.requestId,
        requireReady: true,
        testHints: input.testHints,
      });
      const resolved = resolveNormalizedBookingResult(adapterResult);
      if (
        resolved.outcome !== "BOOKED" ||
        !providerBookingMetadataReconciled(resolved.metadata)
      ) {
        return null;
      }
      return this.finalizeBookingAttempt({
        deliveryId: input.deliveryId,
        booking,
        resolved,
        requestId: input.requestId,
      });
    } catch (error) {
      logger.warn(
        {
          requestId: input.requestId,
          deliveryId: input.deliveryId,
          bookingId: booking.id,
          err: error,
        },
        "booking_unknown_reconciliation_failed",
      );
      return null;
    }
  }

  private async loadAuthorizedDelivery(
    deliveryId: string,
    userId: string,
    role: UserRole,
  ) {
    const delivery =
      role === "ADMIN"
        ? await this.deliveryRepo.findById(deliveryId)
        : await this.deliveryRepo.findByIdForCustomer(deliveryId, userId);
    if (!delivery) {
      throw new AppError("Delivery not found.", {
        statusCode: 404,
        code: ErrorCodes.DELIVERY_NOT_FOUND,
      });
    }
    return delivery;
  }

  private async persistIdempotencyIfNeeded(
    input: {
      userId: string;
      deliveryId: string;
      idempotencyKey?: string;
      requestHash: string;
    },
    response: ReturnType<typeof mapConfirmResponse>,
  ) {
    if (!input.idempotencyKey) {
      return;
    }
    try {
      await this.bookingRepo.saveConfirmIdempotency({
        customerId: input.userId,
        key: input.idempotencyKey,
        requestHash: input.requestHash,
        deliveryId: input.deliveryId,
        responsePayload: response,
      });
    } catch (error) {
      const target =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.meta?.target
          : undefined;
      const isUniqueKeyViolation =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002" &&
        (Array.isArray(target)
          ? target.includes("key")
          : typeof target === "string" && target.includes("key"));
      if (!isUniqueKeyViolation) {
        throw error;
      }
      const existing = await this.bookingRepo.findConfirmIdempotency(
        input.userId,
        input.idempotencyKey,
      );
      if (
        existing &&
        existing.requestHash === input.requestHash &&
        existing.deliveryId === input.deliveryId
      ) {
        return;
      }
      throw new AppError("Idempotency key reused with a different request.", {
        statusCode: 409,
        code: ErrorCodes.IDEMPOTENCY_CONFLICT,
      });
    }
  }
}

export const bookingService = new BookingService();

// Reference terminal statuses for tests/documentation.
export { CONFIRMABLE_STATUSES, TERMINAL_BOOKING_STATUSES };
