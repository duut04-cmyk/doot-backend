import { logger } from "../../../config/logger.js";
import { AppError } from "../../../core/errors/app-error.js";
import { ErrorCodes } from "../../../core/errors/error-codes.js";
import { paymentRepository, type IPaymentRepository } from "../payment.repository.js";
import { paymentService, type PaymentService } from "../payment.service.js";
import type { NormalizedPaymentWebhookEvent } from "./payment-webhook.types.js";

export class PaymentWebhookService {
  constructor(
    private readonly payments: PaymentService = paymentService,
    private readonly paymentRepo: IPaymentRepository = paymentRepository,
  ) {}

  async process(input: {
    requestId: string;
    event: NormalizedPaymentWebhookEvent;
    paymentId: string;
  }) {
    switch (input.event.eventType) {
      case "PAYMENT_SUCCESS":
        await this.payments.markPaymentPaid({
          paymentId: input.paymentId,
          gatewayPaymentId: input.event.gatewayPaymentId,
          paymentMethod: input.event.paymentMethod,
        });
        break;
      case "PAYMENT_FAILED": {
        const current = await this.paymentRepo.findById(input.paymentId);
        if (current?.status === "PAID") {
          break;
        }
        await this.payments.markPaymentFailed({
          paymentId: input.paymentId,
          failureCode: input.event.failureCode,
          failureMessage: input.event.failureMessage,
        });
        break;
      }
      case "PAYMENT_PENDING": {
        const current = await this.paymentRepo.findById(input.paymentId);
        if (current?.status === "PAID") {
          break;
        }
        await this.payments.markPaymentPending({
          paymentId: input.paymentId,
          gatewayOrderId: input.event.gatewayOrderId,
        });
        break;
      }
      case "REFUND_SUCCESS":
      case "REFUND_FAILED":
        await this.processRefundEvent(input);
        break;
      default:
        break;
    }

    logger.info(
      {
        requestId: input.requestId,
        eventType: input.event.eventType,
        paymentId: input.paymentId,
      },
      "payment_webhook_processed",
    );

    return { processingStatus: "PROCESSED" as const };
  }

  private async processRefundEvent(input: {
    requestId: string;
    event: NormalizedPaymentWebhookEvent;
    paymentId: string;
  }) {
    const gatewayRefundId = input.event.gatewayRefundId;
    if (!gatewayRefundId) {
      throw new AppError("Refund webhook missing refund id.", {
        statusCode: 422,
        code: ErrorCodes.CASHFREE_WEBHOOK_MALFORMED,
      });
    }

    const refund =
      (await this.paymentRepo.findRefundByGatewayRefundId(gatewayRefundId)) ?? null;

    if (!refund) {
      throw new AppError("Refund not found for Cashfree refund id.", {
        statusCode: 404,
        code: ErrorCodes.REFUND_NOT_FOUND,
      });
    }

    if (refund.paymentId !== input.paymentId) {
      throw new AppError("Refund does not belong to payment.", {
        statusCode: 409,
        code: ErrorCodes.PAYMENT_GATEWAY_MISMATCH,
      });
    }

    if (refund.status === "SUCCESS") {
      // Duplicate success webhook — idempotent no-op.
      return;
    }

    if (input.event.eventType === "REFUND_SUCCESS") {
      // The gateway is authoritative: a success may arrive after a local
      // FAILED (e.g. a timeout was misread as a failure, then retried).
      const lateSuccessAfterFailure = refund.status === "FAILED";
      try {
        await this.payments.markRefundSuccessful({
          refundId: refund.id,
          gatewayRefundId: refund.gatewayRefundId ?? gatewayRefundId,
          gatewayRefundReference:
            refund.gatewayRefundReference ??
            (gatewayRefundId !== refund.gatewayRefundId ? gatewayRefundId : null),
          allowFromFailed: lateSuccessAfterFailure,
        });
      } catch (error) {
        // A late success that would exceed the paid amount means another
        // refund already consumed the capacity. Alert loudly, but acknowledge
        // the webhook so Cashfree does not retry forever.
        if (
          lateSuccessAfterFailure &&
          error instanceof AppError &&
          error.code === ErrorCodes.REFUND_EXCEEDS_PAID
        ) {
          logger.error(
            {
              requestId: input.requestId,
              paymentId: input.paymentId,
              refundId: refund.id,
              gatewayRefundId,
            },
            "refund_late_success_exceeds_paid_amount_reconciliation_required",
          );
          await this.payments.recordRefundReconciliationConflict({
            refundId: refund.id,
            failureCode: "LATE_SUCCESS_EXCEEDS_PAID_AMOUNT",
            failureMessage:
              "Gateway reported success after a local failure but the refund would exceed the paid amount. Manual reconciliation required.",
          });
          return;
        }
        throw error;
      }
      return;
    }

    if (refund.status === "FAILED") {
      // Duplicate failure webhook — idempotent no-op.
      return;
    }

    await this.payments.markRefundFailed({
      refundId: refund.id,
      failureCode: "GATEWAY_REFUND_FAILED",
      reason: input.event.failureMessage ?? "Refund failed via webhook.",
    });
  }
}

export const paymentWebhookService = new PaymentWebhookService();
