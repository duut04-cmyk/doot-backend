import { Prisma, type StatusEventSource, type UserRole } from "@prisma/client";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import {
  bookingRepository,
  type IBookingRepository,
} from "../booking/booking.repository.js";
import { appendProviderCostAudit } from "../booking/booking.provider-cost.js";
import { loadAuthorizedDelivery } from "../delivery/delivery-access.js";
import {
  deliveryRepository,
  type IDeliveryRepository,
} from "../delivery/delivery.repository.js";
import {
  deliveryLifecycleService,
  type DeliveryLifecycleService,
} from "../delivery/delivery-lifecycle.service.js";
import {
  providerRepository,
  type IProviderRepository,
} from "../provider/provider.repository.js";
import {
  ProviderAdapterExecutor,
  providerAdapterExecutor,
} from "../provider/adapters/provider-adapter-executor.js";
import { buildCancellationCorrelationReference } from "./cancellation.constants.js";
import {
  canCancelWithBooking,
  isProviderCancellationEligible,
} from "./cancellation.eligibility.js";
import {
  classifyCancellationError,
  resolveCancellationResult,
} from "./cancellation.provider-outcome.js";
import {
  cancellationRepository,
  type CancellationResponsePayload,
  type ICancellationRepository,
} from "./cancellation.repository.js";
import {
  paymentRepository,
  type IPaymentRepository,
} from "../payment/payment.repository.js";
import { paymentService, type PaymentService } from "../payment/payment.service.js";
import { refundPrepaidAfterCancellation } from "./cancellation-refund.js";
import { SHIPROCKET_PROVIDER_CODE } from "../provider/adapters/shiprocket/shiprocket.constants.js";
import {
  hasShiprocketPostAwbCancelReferences,
  resolveShiprocketNumericOrderIdForCancel,
} from "../provider/adapters/shiprocket/shiprocket-cancel.util.js";

export class CancellationService {
  constructor(
    private readonly deliveryRepo: IDeliveryRepository = deliveryRepository,
    private readonly bookingRepo: IBookingRepository = bookingRepository,
    private readonly providerRepo: IProviderRepository = providerRepository,
    private readonly cancellationRepo: ICancellationRepository = cancellationRepository,
    private readonly lifecycle: DeliveryLifecycleService = deliveryLifecycleService,
    private readonly adapterExecutor: ProviderAdapterExecutor = providerAdapterExecutor,
    private readonly payments: IPaymentRepository = paymentRepository,
    private readonly paymentSvc: PaymentService = paymentService,
  ) {}

  async cancel(input: {
    deliveryId: string;
    userId: string;
    role: UserRole;
    requestId: string;
    reasonCode: string;
    reasonMessage?: string | null;
    idempotencyKey?: string;
    requestHash: string;
  }) {
    if (input.idempotencyKey) {
      const cached = await this.cancellationRepo.findIdempotency(
        input.userId,
        input.idempotencyKey,
      );
      if (cached) {
        if (
          cached.requestHash !== input.requestHash ||
          cached.deliveryId !== input.deliveryId
        ) {
          throw new AppError("Idempotency key reused with a different request.", {
            statusCode: 409,
            code: ErrorCodes.IDEMPOTENCY_CONFLICT,
          });
        }
        return { success: true as const, data: cached.responsePayload };
      }
    }

    const delivery = await loadAuthorizedDelivery(
      this.deliveryRepo,
      input.deliveryId,
      input.userId,
      input.role,
    );

    const latestBooking = await this.bookingRepo.findLatestByDeliveryId(
      input.deliveryId,
    );

    const shiprocketOrderId =
      latestBooking?.providerCode === SHIPROCKET_PROVIDER_CODE
        ? resolveShiprocketNumericOrderIdForCancel({
            providerOrderId: latestBooking.providerOrderId,
            quoteSnapshot: latestBooking.quoteSnapshot,
          })
        : null;
    const hasPostAwbReference =
      latestBooking?.providerCode === SHIPROCKET_PROVIDER_CODE
        ? hasShiprocketPostAwbCancelReferences({
            providerReference: latestBooking.providerReference,
            quoteSnapshot: latestBooking.quoteSnapshot,
          })
        : false;

    const eligibility = canCancelWithBooking({
      deliveryStatus: delivery.status,
      bookingStatus: latestBooking?.status ?? null,
      role: input.role,
      providerCode: latestBooking?.providerCode ?? null,
      hasResolvableShiprocketOrderId: shiprocketOrderId != null,
      hasPostAwbReference,
    });

    if (!eligibility.allowed) {
      if (latestBooking?.status === "UNKNOWN") {
        throw new AppError(
          "Booking outcome is unknown. Reconciliation is required before cancellation.",
          {
            statusCode: 409,
            code: ErrorCodes.PROVIDER_BOOKING_RECONCILIATION_REQUIRED,
          },
        );
      }
      throw new AppError("Delivery cannot be cancelled.", {
        statusCode: 422,
        code: ErrorCodes.CANCELLATION_NOT_ALLOWED,
      });
    }

    if (
      eligibility.path === "ADMIN_POST_AWB_COST_HOLD" &&
      delivery.status !== "BOOKING"
    ) {
      throw new AppError("Delivery cannot be cancelled.", {
        statusCode: 422,
        code: ErrorCodes.CANCELLATION_NOT_ALLOWED,
      });
    }

    const latestCancellation = await this.cancellationRepo.findLatestByDeliveryId(
      input.deliveryId,
    );
    if (latestCancellation?.status === "UNKNOWN") {
      throw new AppError(
        "Cancellation outcome is unknown. Reconciliation is required before retrying.",
        {
          statusCode: 409,
          code: ErrorCodes.CANCELLATION_UNKNOWN,
        },
      );
    }

    const processing = await this.cancellationRepo.findProcessingByDeliveryId(
      input.deliveryId,
    );
    if (processing) {
      throw new AppError("Cancellation is already in progress.", {
        statusCode: 409,
        code: ErrorCodes.CANCELLATION_IN_PROGRESS,
      });
    }

    const attemptNumber = await this.cancellationRepo.getNextAttemptNumber(
      input.deliveryId,
    );
    const correlationReference = buildCancellationCorrelationReference(
      delivery.reference,
      attemptNumber,
    );

    let record;
    try {
      record = await this.cancellationRepo.create({
        deliveryId: input.deliveryId,
        providerBookingId: latestBooking?.id ?? null,
        providerId: latestBooking?.providerId ?? null,
        reasonCode: input.reasonCode,
        reasonMessage: input.reasonMessage ?? null,
        status: "PROCESSING",
        correlationReference,
        requestId: input.requestId,
      });
    } catch (error) {
      const target =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.meta?.target
          : undefined;
      const targetText = Array.isArray(target)
        ? target.join(",")
        : typeof target === "string"
          ? target
          : "";
      const isActiveCancellationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002" &&
        (targetText.includes("deliveryId") ||
          targetText.includes("one_processing") ||
          targetText.includes("DeliveryCancellation_one_processing_per_delivery"));
      if (isActiveCancellationConflict) {
        throw new AppError("Cancellation is already in progress.", {
          statusCode: 409,
          code: ErrorCodes.CANCELLATION_IN_PROGRESS,
          cause: error,
        });
      }
      throw error;
    }

    logger.info(
      {
        deliveryId: input.deliveryId,
        cancellationId: record.id,
        path: eligibility.path,
        role: input.role,
      },
      "cancellation.started",
    );

    let resolved;
    if (eligibility.localOnly) {
      resolved = {
        outcome: "CANCELLED" as const,
        providerCancellationReference: null,
        cancelledAt: new Date(),
        failureCode: null,
        failureMessage: null,
      };
    } else {
      const provider = latestBooking
        ? await this.providerRepo.findById(latestBooking.providerId)
        : null;
      if (!provider || !isProviderCancellationEligible(provider)) {
        await this.cancellationRepo.finalize({
          cancellationId: record.id,
          status: "REJECTED",
          failureCode: ErrorCodes.PROVIDER_OPERATION_UNAVAILABLE,
          failureMessage: "Provider cancellation is unavailable.",
        });
        throw new AppError("Provider cancellation is unavailable.", {
          statusCode: 422,
          code: ErrorCodes.PROVIDER_OPERATION_UNAVAILABLE,
        });
      }

      const providerBookingIdForCancel =
        latestBooking!.providerCode === SHIPROCKET_PROVIDER_CODE
          ? shiprocketOrderId
          : latestBooking!.providerOrderId;

      if (!providerBookingIdForCancel) {
        resolved = {
          outcome: "REJECTED" as const,
          providerCancellationReference: null,
          cancelledAt: null,
          failureCode: ErrorCodes.PROVIDER_CANCELLATION_REJECTED,
          failureMessage:
            latestBooking!.providerCode === SHIPROCKET_PROVIDER_CODE
              ? "Shiprocket order id is missing or invalid for cancellation."
              : "Provider booking id is missing for cancellation.",
        };
      } else {
        try {
          const result = await this.adapterExecutor.execute({
            providerCode: latestBooking!.providerCode,
            operation: "cancelBooking",
            payload: {
              providerBookingId: providerBookingIdForCancel,
              reason: input.reasonMessage ?? input.reasonCode,
            },
            requestId: input.requestId,
          });
          resolved = resolveCancellationResult(result);
        } catch (error) {
          resolved = classifyCancellationError(error);
        }
      }
    }

    const now = new Date();

    if (resolved.outcome !== "CANCELLED") {
      const finalStatus = resolved.outcome === "UNKNOWN" ? "UNKNOWN" : "REJECTED";
      const finalized = await this.cancellationRepo.finalize({
        cancellationId: record.id,
        status: finalStatus,
        providerCancellationReference: resolved.providerCancellationReference,
        cancelledAt: null,
        failureCode: resolved.failureCode,
        failureMessage: resolved.failureMessage,
      });

      const refreshed = await this.deliveryRepo.findById(input.deliveryId);
      const response: CancellationResponsePayload = {
        delivery: {
          id: delivery.id,
          reference: delivery.reference,
          status: refreshed?.status ?? delivery.status,
        },
        cancellation: {
          id: finalized.id,
          status: finalized.status,
          reasonCode: finalized.reasonCode,
          cancelledAt: null,
        },
        refund: null,
      };

      if (input.idempotencyKey && finalStatus === "REJECTED") {
        // Do not cache UNKNOWN as success; REJECTED may be cached for identical retries.
        try {
          await this.cancellationRepo.saveIdempotency({
            customerId: input.userId,
            key: input.idempotencyKey,
            requestHash: input.requestHash,
            deliveryId: input.deliveryId,
            responsePayload: response,
          });
        } catch {
          // best effort
        }
      }

      if (finalStatus === "REJECTED") {
        throw new AppError(finalized.failureMessage ?? "Cancellation was rejected.", {
          statusCode: 422,
          code: ErrorCodes.PROVIDER_CANCELLATION_REJECTED,
        });
      }

      throw new AppError("Cancellation outcome is unknown.", {
        statusCode: 503,
        code: ErrorCodes.CANCELLATION_UNKNOWN,
      });
    }

    // Provider (or local) confirmed cancel — transition delivery before marking
    // DeliveryCancellation CANCELLED and before any customer refund.
    const eventSource: StatusEventSource =
      eligibility.path === "ADMIN_POST_AWB_COST_HOLD" || input.role === "ADMIN"
        ? "ADMIN"
        : "CUSTOMER";
    const expectedFrom =
      eligibility.path === "ADMIN_POST_AWB_COST_HOLD"
        ? (["BOOKING"] as const)
        : ([delivery.status] as const);

    let transitioned;
    try {
      transitioned = await this.lifecycle.transition({
        deliveryId: input.deliveryId,
        currentStatus: delivery.status,
        toStatus: "CANCELLED",
        expectedFromStatuses: [...expectedFrom],
        source: eventSource,
        reason:
          eligibility.path === "ADMIN_POST_AWB_COST_HOLD"
            ? "Admin cancelled Shiprocket shipment on cost hold/pending"
            : "Delivery cancelled",
        metadata: {
          cancellationId: record.id,
          cancellationPath: eligibility.path,
        },
      });
    } catch (error) {
      await this.cancellationRepo.finalize({
        cancellationId: record.id,
        status: "UNKNOWN",
        providerCancellationReference: resolved.providerCancellationReference,
        cancelledAt: null,
        failureCode: ErrorCodes.CANCELLATION_UNKNOWN,
        failureMessage:
          "Provider cancellation was confirmed but local delivery transition failed. Reconciliation required; do not retry provider cancel blindly.",
      });
      throw new AppError(
        "Provider cancellation was confirmed but local delivery state could not be updated. Reconciliation required.",
        {
          statusCode: 503,
          code: ErrorCodes.CANCELLATION_UNKNOWN,
          cause: error instanceof Error ? error : undefined,
        },
      );
    }

    if (!transitioned) {
      await this.cancellationRepo.finalize({
        cancellationId: record.id,
        status: "UNKNOWN",
        providerCancellationReference: resolved.providerCancellationReference,
        cancelledAt: null,
        failureCode: ErrorCodes.CANCELLATION_UNKNOWN,
        failureMessage:
          "Provider cancellation was confirmed but delivery was no longer in the expected state. Reconciliation required; do not retry provider cancel blindly.",
      });
      throw new AppError(
        "Provider cancellation was confirmed but local delivery state could not be updated. Reconciliation required.",
        {
          statusCode: 503,
          code: ErrorCodes.CANCELLATION_UNKNOWN,
        },
      );
    }

    const finalized = await this.cancellationRepo.finalize({
      cancellationId: record.id,
      status: "CANCELLED",
      providerCancellationReference: resolved.providerCancellationReference,
      cancelledAt: now,
      failureCode: null,
      failureMessage: null,
    });

    if (
      eligibility.path === "ADMIN_POST_AWB_COST_HOLD" &&
      latestBooking &&
      (latestBooking.status === "PENDING_COST" || latestBooking.status === "HOLD")
    ) {
      try {
        const audit = appendProviderCostAudit(latestBooking.providerCostAudit, {
          at: now.toISOString(),
          source: "OPERATOR_OVERRIDE",
          decision: latestBooking.absorptionDecision ?? "PENDING_CHARGE",
          quotedProviderCost: String(
            latestBooking.quotedAmount ?? latestBooking.quoteSnapshot.amount,
          ),
          actualProviderCost:
            latestBooking.bookedAmount != null
              ? String(latestBooking.bookedAmount)
              : null,
          variance:
            latestBooking.providerCostVariance != null
              ? String(latestBooking.providerCostVariance)
              : null,
          absorptionAmount:
            latestBooking.absorbedAmount != null
              ? String(latestBooking.absorbedAmount)
              : null,
          holdReason: latestBooking.holdReason,
          note: "Admin cancelled Shiprocket shipment while delivery remained BOOKING (cost pending/hold). Provider refs retained.",
          operatorUserId: input.userId,
        });
        await this.bookingRepo.finalizeBooking({
          bookingId: latestBooking.id,
          status: latestBooking.status,
          providerOrderId: latestBooking.providerOrderId,
          providerReference: latestBooking.providerReference,
          providerStatus: latestBooking.providerStatus,
          bookedAmount: latestBooking.bookedAmount,
          bookedCurrency: latestBooking.bookedCurrency,
          quoteSnapshot: latestBooking.quoteSnapshot,
          absorptionDecision: latestBooking.absorptionDecision,
          providerCostVariance: latestBooking.providerCostVariance,
          absorbedAmount: latestBooking.absorbedAmount,
          providerCostSource: latestBooking.providerCostSource,
          providerCostVerifiedAt: latestBooking.providerCostVerifiedAt,
          statementDebitAmount: latestBooking.statementDebitAmount,
          statementCreditAmount: latestBooking.statementCreditAmount,
          holdReason: latestBooking.holdReason,
          providerCostAudit: audit,
          failureMessage:
            latestBooking.failureMessage ??
            "Admin cancelled provider shipment; delivery CANCELLED. Booking cost state retained for audit.",
        });
      } catch (error) {
        logger.warn(
          {
            deliveryId: input.deliveryId,
            bookingId: latestBooking.id,
            err: error instanceof Error ? error.message : "unknown",
          },
          "cancellation_provider_cost_audit_append_failed",
        );
      }
    }

    const refundSummary = await refundPrepaidAfterCancellation({
      deliveryId: input.deliveryId,
      cancellationId: finalized.id,
      reasonCode: input.reasonCode,
      reasonMessage: input.reasonMessage ?? null,
      payments: this.payments,
      paymentSvc: this.paymentSvc,
    });

    const refreshed = await this.deliveryRepo.findById(input.deliveryId);
    const response: CancellationResponsePayload = {
      delivery: {
        id: delivery.id,
        reference: delivery.reference,
        status: refreshed?.status ?? "CANCELLED",
      },
      cancellation: {
        id: finalized.id,
        status: finalized.status,
        reasonCode: finalized.reasonCode,
        cancelledAt: finalized.cancelledAt?.toISOString() ?? null,
      },
      refund: refundSummary,
    };

    if (input.idempotencyKey) {
      try {
        await this.cancellationRepo.saveIdempotency({
          customerId: input.userId,
          key: input.idempotencyKey,
          requestHash: input.requestHash,
          deliveryId: input.deliveryId,
          responsePayload: response,
        });
      } catch {
        // best effort
      }
    }

    logger.info(
      {
        deliveryId: input.deliveryId,
        cancellationId: finalized.id,
        path: eligibility.path,
      },
      "cancellation.succeeded",
    );

    return { success: true as const, data: response };
  }

  async getCancellation(input: { deliveryId: string; userId: string; role: UserRole }) {
    await loadAuthorizedDelivery(
      this.deliveryRepo,
      input.deliveryId,
      input.userId,
      input.role,
    );
    const cancellation = await this.cancellationRepo.findLatestByDeliveryId(
      input.deliveryId,
    );
    if (!cancellation) {
      throw new AppError("Cancellation not found.", {
        statusCode: 404,
        code: ErrorCodes.CANCELLATION_NOT_FOUND,
      });
    }
    const delivery = await this.deliveryRepo.findById(input.deliveryId);
    return {
      success: true as const,
      data: {
        delivery: {
          id: input.deliveryId,
          reference: delivery?.reference ?? "",
          status: delivery?.status ?? "CREATED",
        },
        cancellation: {
          id: cancellation.id,
          status: cancellation.status,
          reasonCode: cancellation.reasonCode,
          cancelledAt: cancellation.cancelledAt?.toISOString() ?? null,
          failureCode: cancellation.failureCode,
          failureMessage: cancellation.failureMessage,
        },
      },
    };
  }
}

export const cancellationService = new CancellationService();
