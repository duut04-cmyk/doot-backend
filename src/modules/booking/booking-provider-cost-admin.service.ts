import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import { logger } from "../../config/logger.js";
import { bookingRepository, type IBookingRepository } from "./booking.repository.js";
import {
  appendProviderCostAudit,
  applyProviderCostGate,
  resolveActualProviderCostFromStatement,
} from "./booking.provider-cost.js";
import { decimalToInrNumber } from "../provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import {
  shiprocketAccountService,
  type ShiprocketAccountService,
} from "../provider/adapters/shiprocket/shiprocket-account.service.js";
import {
  providerAdapterResolver,
  type ProviderAdapterResolver,
} from "../provider/adapters/provider-adapter-resolver.js";
import {
  deliveryRepository,
  type IDeliveryRepository,
} from "../delivery/delivery.repository.js";
import {
  paymentRepository,
  type IPaymentRepository,
} from "../payment/payment.repository.js";
import {
  cancellationRepository,
  type ICancellationRepository,
} from "../cancellation/cancellation.repository.js";
import { recordProviderCostAbsorptionLedger } from "./booking.provider-cost-ledger.js";
import { mapProviderCostReviewCustomerRefund } from "./booking-provider-cost-admin.refund.js";
import {
  buildProviderCostAdminActions,
  clampProviderCostReviewPagination,
  getReviewAbsorptionCapInr,
  listProviderCostReviewFromDb,
  mapProviderCostAuditHistory,
  mapProviderCostReviewRow,
} from "./booking-provider-cost-admin.review.js";
import type {
  ProviderCostReviewDetail,
  ProviderCostReviewFilter,
  ProviderCostReviewQueueResponse,
  ProviderCostTrackingHistoryItem,
} from "./booking-provider-cost-admin.types.js";
import { PROVIDER_COST_REVIEW_FILTERS } from "./booking-provider-cost-admin.types.js";
import {
  trackingRepository,
  type ITrackingRepository,
} from "../tracking/tracking.repository.js";
import { canCancelWithBooking } from "../cancellation/cancellation.eligibility.js";
import {
  hasShiprocketPostAwbCancelReferences,
  resolveShiprocketNumericOrderIdForCancel,
} from "../provider/adapters/shiprocket/shiprocket-cancel.util.js";

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoYmd(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export class BookingProviderCostAdminService {
  constructor(
    private readonly bookingRepo: IBookingRepository = bookingRepository,
    private readonly deliveryRepo: IDeliveryRepository = deliveryRepository,
    private readonly paymentRepo: IPaymentRepository = paymentRepository,
    private readonly account: ShiprocketAccountService = shiprocketAccountService,
    private readonly adapterResolver: ProviderAdapterResolver = providerAdapterResolver,
    private readonly cancellationRepo: ICancellationRepository = cancellationRepository,
    private readonly trackingRepo: ITrackingRepository = trackingRepository,
  ) {}

  /**
   * Block cost mutations while an admin post-AWB cancel is in flight, or after
   * the delivery has already been cancelled (Stage 3L.8 race guard).
   */
  private async assertSafeForProviderCostMutation(deliveryId: string): Promise<void> {
    const delivery = await this.deliveryRepo.findById(deliveryId);
    if (!delivery) {
      throw new AppError("Delivery not found.", {
        statusCode: 404,
        code: ErrorCodes.DELIVERY_NOT_FOUND,
      });
    }
    if (delivery.status === "CANCELLED") {
      throw new AppError(
        "Delivery is cancelled; provider-cost reconciliation is no longer allowed.",
        {
          statusCode: 409,
          code: ErrorCodes.BOOKING_NOT_ALLOWED,
        },
      );
    }

    const processing =
      await this.cancellationRepo.findProcessingByDeliveryId(deliveryId);
    if (processing) {
      throw new AppError(
        "Cancellation is in progress; provider-cost reconciliation is blocked.",
        {
          statusCode: 409,
          code: ErrorCodes.CANCELLATION_IN_PROGRESS,
        },
      );
    }
  }

  async listReviewQueue(input?: {
    filter?: ProviderCostReviewFilter;
    page?: number;
    limit?: number;
  }) {
    const filter = PROVIDER_COST_REVIEW_FILTERS.includes(
      input?.filter as ProviderCostReviewFilter,
    )
      ? (input?.filter as ProviderCostReviewFilter)
      : "all";
    const { page, limit } = clampProviderCostReviewPagination(input ?? {});
    const absorptionCapInr = getReviewAbsorptionCapInr();

    const { items, deliveryById, total } = await listProviderCostReviewFromDb({
      filter,
      page,
      limit,
    });

    const queueItems = await Promise.all(
      items.map(async (booking) => {
        const delivery = deliveryById.get(booking.deliveryId);
        if (!delivery) {
          throw new AppError("Delivery not found for review booking.", {
            statusCode: 500,
            code: ErrorCodes.DELIVERY_NOT_FOUND,
          });
        }

        const [latestTracking, latestCancellation, processingCancellation] =
          await Promise.all([
            this.trackingRepo.findLatestByDeliveryId(booking.deliveryId),
            this.cancellationRepo.findLatestByDeliveryId(booking.deliveryId),
            this.cancellationRepo.findProcessingByDeliveryId(booking.deliveryId),
          ]);

        return mapProviderCostReviewRow({
          booking,
          delivery,
          latestTracking,
          cancellation: latestCancellation,
          cancellationProcessing: Boolean(processingCancellation),
          absorptionCapInr,
        });
      }),
    );

    const data: ProviderCostReviewQueueResponse = {
      items: queueItems,
      page,
      limit,
      total,
      filter,
      absorptionCapInr,
    };

    return {
      success: true as const,
      data,
    };
  }

  async getReviewDetail(bookingId: string) {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new AppError("Booking not found.", {
        statusCode: 404,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }
    if (booking.providerCode !== "SHIPROCKET") {
      throw new AppError("Review detail is only available for Shiprocket bookings.", {
        statusCode: 404,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }

    const delivery = await this.deliveryRepo.findById(booking.deliveryId);
    if (!delivery) {
      throw new AppError("Delivery not found.", {
        statusCode: 404,
        code: ErrorCodes.DELIVERY_NOT_FOUND,
      });
    }

    const absorptionCapInr = getReviewAbsorptionCapInr();
    const [
      latestTracking,
      trackingPage,
      latestCancellation,
      processingCancellation,
      payment,
      refunds,
    ] = await Promise.all([
      this.trackingRepo.findLatestByDeliveryId(booking.deliveryId),
      this.trackingRepo.listByDeliveryId(booking.deliveryId, 1, 50),
      this.cancellationRepo.findLatestByDeliveryId(booking.deliveryId),
      this.cancellationRepo.findProcessingByDeliveryId(booking.deliveryId),
      this.paymentRepo.findByDeliveryId(booking.deliveryId),
      this.paymentRepo.listRefundsByDeliveryId(booking.deliveryId),
    ]);

    const base = mapProviderCostReviewRow({
      booking,
      delivery: {
        id: delivery.id,
        reference: delivery.reference,
        status: delivery.status,
        createdAt: delivery.createdAt,
        updatedAt: delivery.updatedAt,
      },
      latestTracking,
      cancellation: latestCancellation,
      cancellationProcessing: Boolean(processingCancellation),
      absorptionCapInr,
    });

    const trackingHistory: ProviderCostTrackingHistoryItem[] = trackingPage.items.map(
      (point) => ({
        id: point.id,
        providerStatus: point.providerStatus,
        normalizedStatus: point.normalizedStatus,
        receivedAt: point.receivedAt.toISOString(),
        providerTimestamp: point.providerTimestamp?.toISOString() ?? null,
        source: point.source,
        preConfirmationObservation: point.metadata?.preConfirmationObservation === true,
        trackingUrl: point.trackingUrl,
      }),
    );

    const cancelEligibility = canCancelWithBooking({
      deliveryStatus: delivery.status,
      bookingStatus: booking.status,
      role: "ADMIN",
      providerCode: booking.providerCode,
      hasResolvableShiprocketOrderId: Boolean(
        resolveShiprocketNumericOrderIdForCancel({
          providerOrderId: booking.providerOrderId,
          quoteSnapshot: booking.quoteSnapshot,
        }),
      ),
      hasPostAwbReference: hasShiprocketPostAwbCancelReferences({
        providerReference: booking.providerReference,
        quoteSnapshot: booking.quoteSnapshot,
      }),
    });

    const detail: ProviderCostReviewDetail = {
      ...base,
      providerCostSource: booking.providerCostSource,
      providerCostVerifiedAt: booking.providerCostVerifiedAt?.toISOString() ?? null,
      absorbedAmountInr: booking.absorbedAmount,
      providerCostAudit: booking.providerCostAudit,
      providerCostAuditHistory: mapProviderCostAuditHistory(booking.providerCostAudit),
      customerRefund: mapProviderCostReviewCustomerRefund({
        payment,
        refunds,
        cancellationStatus: latestCancellation?.status ?? null,
      }),
      trackingHistory,
      cancellationPath: cancelEligibility.path,
      actions: buildProviderCostAdminActions({
        booking,
        deliveryStatus: delivery.status,
        cancellationProcessing: Boolean(processingCancellation),
      }),
    };

    return { success: true as const, data: detail };
  }

  /**
   * Re-read Shiprocket statement for AWB and re-apply absorption gate.
   * Never changes customer payable. Never creates a second Shiprocket order.
   */
  async reconcileFromStatement(input: {
    bookingId: string;
    adminUserId: string;
    requestId: string;
    reason: string;
  }) {
    const reason = input.reason.trim();
    if (reason.length < 3) {
      throw new AppError("A reconciliation reason is required.", {
        statusCode: 400,
        code: ErrorCodes.VALIDATION_ERROR,
      });
    }

    const booking = await this.bookingRepo.findById(input.bookingId);
    if (!booking) {
      throw new AppError("Booking not found.", {
        statusCode: 404,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }
    if (booking.providerCode !== "SHIPROCKET") {
      throw new AppError(
        "Provider cost reconciliation is only supported for Shiprocket.",
        {
          statusCode: 422,
          code: ErrorCodes.VALIDATION_ERROR,
        },
      );
    }

    await this.assertSafeForProviderCostMutation(booking.deliveryId);

    const metadata = booking.quoteSnapshot.providerMetadata ?? {};
    const awb =
      typeof metadata.shiprocketAwbCode === "string"
        ? metadata.shiprocketAwbCode
        : null;
    const channelOrderId =
      typeof metadata.shiprocketChannelOrderId === "string"
        ? metadata.shiprocketChannelOrderId
        : null;

    const resolved = await this.adapterResolver.resolveForExecution({
      providerCode: "SHIPROCKET",
      operation: "healthCheck",
      requestId: input.requestId,
      requireReady: false,
    });
    const ctx = {
      requestId: input.requestId,
      config: resolved.config,
    };

    const statement = await this.account.getAccountStatement(ctx, {
      from: daysAgoYmd(14),
      to: todayYmd(),
      page: 1,
      perPage: 50,
      search: awb ?? channelOrderId ?? undefined,
    });

    const matched = resolveActualProviderCostFromStatement({
      entries: statement.entries,
      awbCode: awb,
      orderId: booking.providerOrderId,
      channelOrderId,
    });

    const quoted = booking.quotedAmount ?? booking.quoteSnapshot.amount;
    const gate = applyProviderCostGate({
      quotedProviderCost: quoted,
      actualProviderCost: matched.actual,
      costSource: matched.actual != null ? "ACCOUNT_STATEMENT" : null,
    });

    const audit = appendProviderCostAudit(booking.providerCostAudit, {
      ...gate.auditEntry,
      note: reason,
      operatorUserId: input.adminUserId,
      source: "ACCOUNT_STATEMENT",
    });

    const updated = await this.bookingRepo.finalizeBooking({
      bookingId: booking.id,
      status: gate.bookingStatus,
      providerOrderId: booking.providerOrderId,
      providerReference: booking.providerReference,
      providerStatus: booking.providerStatus,
      bookedAmount: gate.bookedAmount,
      bookedCurrency: gate.bookedCurrency,
      quoteSnapshot: booking.quoteSnapshot,
      absorptionDecision: gate.absorption.decision,
      providerCostVariance: decimalToInrNumber(gate.absorption.variance),
      absorbedAmount: decimalToInrNumber(gate.absorption.absorptionAmount),
      providerCostSource: "ACCOUNT_STATEMENT",
      providerCostVerifiedAt:
        gate.absorption.decision === "PENDING_CHARGE" ? null : new Date(),
      statementDebitAmount: Number(matched.debitTotal.toFixed(2)),
      statementCreditAmount: Number(matched.creditTotal.toFixed(2)),
      holdReason: gate.absorption.holdReason,
      providerCostAudit: audit,
      bookedAt: gate.bookingStatus === "BOOKED" ? new Date() : booking.bookedAt,
    });

    if (gate.bookingStatus === "BOOKED") {
      await this.deliveryRepo.transitionStatus({
        deliveryId: booking.deliveryId,
        expectedFromStatuses: ["BOOKING"],
        toStatus: "BOOKED",
        source: "BOOKING",
        reason: "Provider cost reconciled from Shiprocket statement",
        metadata: {
          bookingId: booking.id,
          absorptionDecision: gate.absorption.decision,
          adminUserId: input.adminUserId,
        },
      });

      if (
        gate.absorption.decision === "ABSORBED" &&
        gate.absorption.absorptionAmount != null &&
        gate.absorption.absorptionAmount.gt(0)
      ) {
        const payment = await this.paymentRepo.findByDeliveryId(booking.deliveryId);
        if (payment) {
          await recordProviderCostAbsorptionLedger({
            paymentRepo: this.paymentRepo,
            deliveryId: booking.deliveryId,
            paymentId: payment.id,
            bookingId: booking.id,
            absorbedAmount: gate.absorption.absorptionAmount,
            isOperatorFinanceTest: payment.isOperatorFinanceTest,
            metadata: { source: "ACCOUNT_STATEMENT", reason },
          });
        }
      }
    }

    logger.info(
      {
        requestId: input.requestId,
        bookingId: booking.id,
        decision: gate.absorption.decision,
        adminUserId: input.adminUserId,
      },
      "booking_provider_cost_reconciled_from_statement",
    );

    return { success: true as const, data: updated };
  }

  /**
   * Explicit operator exception to release a HOLD after documented review.
   * Does not silently bypass the cap — requires reason and is audited.
   * Never changes customer payable. Never creates Shiprocket orders.
   */
  async resolveHoldWithOperatorApproval(input: {
    bookingId: string;
    adminUserId: string;
    requestId: string;
    reason: string;
    absorbException: boolean;
  }) {
    const reason = input.reason.trim();
    if (reason.length < 8) {
      throw new AppError("Operator override requires a detailed reason.", {
        statusCode: 400,
        code: ErrorCodes.VALIDATION_ERROR,
      });
    }
    if (!input.absorbException) {
      throw new AppError(
        "Set absorbException=true to explicitly approve above-cap absorption.",
        {
          statusCode: 400,
          code: ErrorCodes.VALIDATION_ERROR,
        },
      );
    }

    const booking = await this.bookingRepo.findById(input.bookingId);
    if (!booking) {
      throw new AppError("Booking not found.", {
        statusCode: 404,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }
    if (booking.status !== "HOLD" && booking.absorptionDecision !== "HOLD") {
      throw new AppError("Booking is not on provider-cost hold.", {
        statusCode: 409,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      });
    }

    await this.assertSafeForProviderCostMutation(booking.deliveryId);

    const now = new Date();
    const absorbed =
      booking.absorbedAmount ??
      (booking.bookedAmount != null && booking.quotedAmount != null
        ? Math.max(0, booking.bookedAmount - booking.quotedAmount)
        : 0);

    const audit = appendProviderCostAudit(booking.providerCostAudit, {
      at: now.toISOString(),
      source: "OPERATOR_OVERRIDE",
      decision: "ABSORBED",
      quotedProviderCost: String(booking.quotedAmount ?? booking.quoteSnapshot.amount),
      actualProviderCost:
        booking.bookedAmount != null ? String(booking.bookedAmount) : null,
      variance:
        booking.providerCostVariance != null
          ? String(booking.providerCostVariance)
          : null,
      absorptionAmount: String(absorbed),
      holdReason: null,
      note: reason,
      operatorUserId: input.adminUserId,
    });

    const updated = await this.bookingRepo.finalizeBooking({
      bookingId: booking.id,
      status: "BOOKED",
      providerOrderId: booking.providerOrderId,
      providerReference: booking.providerReference,
      providerStatus: booking.providerStatus,
      bookedAmount: booking.bookedAmount,
      bookedCurrency: booking.bookedCurrency ?? "INR",
      quoteSnapshot: booking.quoteSnapshot,
      absorptionDecision: "ABSORBED",
      providerCostVariance: booking.providerCostVariance,
      absorbedAmount: absorbed,
      providerCostSource: "OPERATOR_OVERRIDE",
      providerCostVerifiedAt: now,
      holdReason: null,
      providerCostAudit: audit,
      bookedAt: now,
    });

    await this.deliveryRepo.transitionStatus({
      deliveryId: booking.deliveryId,
      expectedFromStatuses: ["BOOKING"],
      toStatus: "BOOKED",
      source: "BOOKING",
      reason: "Operator approved above-cap provider cost absorption",
      metadata: {
        bookingId: booking.id,
        adminUserId: input.adminUserId,
        absorbException: true,
      },
    });

    const payment = await this.paymentRepo.findByDeliveryId(booking.deliveryId);
    if (payment && absorbed > 0) {
      await recordProviderCostAbsorptionLedger({
        paymentRepo: this.paymentRepo,
        deliveryId: booking.deliveryId,
        paymentId: payment.id,
        bookingId: booking.id,
        absorbedAmount: absorbed,
        isOperatorFinanceTest: payment.isOperatorFinanceTest,
        metadata: {
          source: "OPERATOR_OVERRIDE",
          reason,
          adminUserId: input.adminUserId,
        },
      });
    }

    logger.info(
      {
        requestId: input.requestId,
        bookingId: booking.id,
        adminUserId: input.adminUserId,
      },
      "booking_provider_cost_hold_resolved_by_operator",
    );

    return { success: true as const, data: updated };
  }
}

export const bookingProviderCostAdminService = new BookingProviderCostAdminService();
