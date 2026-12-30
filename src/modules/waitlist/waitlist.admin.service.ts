import type {
  WaitlistConfirmationDeliveryStatus,
  WaitlistConfirmationReconciliationAction,
} from "@prisma/client";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import { logger } from "../../config/logger.js";
import type {
  ListWaitlistRegistrationsQuery,
  ResolveWaitlistReconciliationBody,
} from "./waitlist.admin.schema.js";
import {
  classifyWaitlistConfirmationEmailFailure,
  deriveWaitlistConfirmationEmailDisplayState,
  isWaitlistConfirmationEmailAmbiguousErrorCode,
  isWaitlistConfirmationEmailRetryBlockedErrorCode,
  type WaitlistConfirmationEmailDisplayState,
  type WaitlistConfirmationEmailFailureClassification,
} from "./waitlist.confirmation-email.failures.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS,
  isWaitlistConfirmationIdempotencyWindowExpired,
} from "./waitlist.confirmation-email.policy.js";
import {
  classifyWaitlistPromotionPolicyStatus,
  type WaitlistPromotionPolicyStatus,
} from "./waitlist.policy.js";
import {
  waitlistAdminRepository,
  type IWaitlistAdminRepository,
  type WaitlistAdminDetailRecord,
  type WaitlistAdminListRecord,
  type WaitlistAdminStatsRecord,
  type WaitlistConfirmationRetryRecord,
  type WaitlistReconciliationEventRecord,
} from "./waitlist.admin.repository.js";
import { resolveWaitlistRegistrationCutoffAt } from "./waitlist.time.js";
import {
  waitlistDirectConfirmationEmailDelivery,
  type WaitlistDirectConfirmationEmailDelivery,
} from "./waitlist.direct-email.service.js";

export type WaitlistAdminListItemDto = {
  id: string;
  name: string;
  email: string;
  registeredAt: string;
  status: WaitlistAdminListRecord["status"];
  eligibilityStatus: WaitlistAdminListRecord["eligibilityStatus"];
  confirmationEmailStatus: WaitlistAdminListRecord["confirmationEmailStatus"];
  confirmationEmailDisplayState: WaitlistConfirmationEmailDisplayState;
  confirmationEmailAutoRolloutEligible: boolean;
  confirmationEmailDeliveryStatus: WaitlistConfirmationDeliveryStatus;
  confirmationEmailAttempts: number;
  confirmationEmailSentAt: string | null;
};

export type WaitlistReconciliationEventDto = {
  id: string;
  action: WaitlistConfirmationReconciliationAction;
  actorUserId: string;
  reason: string;
  previousStatus: WaitlistReconciliationEventRecord["previousStatus"];
  previousErrorCode: string | null;
  providerMessageId: string | null;
  resultingStatus: WaitlistReconciliationEventRecord["resultingStatus"];
  resultingErrorCode: string | null;
  createdAt: string;
};

export type WaitlistDeliveryEventDto = {
  id: string;
  svixId: string;
  eventType: string;
  providerEmailId: string | null;
  occurredAt: string;
  receivedAt: string;
  applied: boolean;
  resultingDeliveryStatus: WaitlistConfirmationDeliveryStatus | null;
};

export type UnmatchedWaitlistDeliveryEventDto = {
  id: string;
  eventType: string;
  providerEmailId: string | null;
  occurredAt: string;
  receivedAt: string;
};

export type WaitlistAdminDetailDto = {
  id: string;
  name: string;
  email: string;
  source: string;
  registeredAt: string;
  status: WaitlistAdminDetailRecord["status"];
  eligibilityStatus: WaitlistAdminDetailRecord["eligibilityStatus"];
  promotionStartsAt: string;
  promotionEndsAt: string;
  promotionPolicyStatus: WaitlistPromotionPolicyStatus;
  confirmationEmailStatus: WaitlistAdminDetailRecord["confirmationEmailStatus"];
  confirmationEmailDisplayState: WaitlistConfirmationEmailDisplayState;
  confirmationEmailAutoRolloutEligible: boolean;
  confirmationEmailFailureClassification: WaitlistConfirmationEmailFailureClassification | null;
  confirmationEmailAttempts: number;
  confirmationEmailMaxAttempts: number;
  confirmationEmailLastAttemptAt: string | null;
  confirmationEmailSentAt: string | null;
  confirmationEmailNextAttemptAt: string | null;
  confirmationEmailProviderMessageId: string | null;
  confirmationEmailErrorCode: string | null;
  confirmationEmailErrorMessage: string | null;
  confirmationEmailFirstSubmittedAt: string | null;
  confirmationEmailPayloadFingerprint: string | null;
  confirmationEmailDeliveryStatus: WaitlistConfirmationDeliveryStatus;
  confirmationEmailLastDeliveryEventAt: string | null;
  confirmationEmailDeliveredAt: string | null;
  confirmationEmailCanRetry: boolean;
  confirmationEmailRetryBlockedReason: string | null;
  confirmationEmailCanRecover: boolean;
  confirmationEmailRecoveryBlockedReason: string | null;
  reconciliationEvents: WaitlistReconciliationEventDto[];
  confirmationDeliveryEvents: WaitlistDeliveryEventDto[];
};

export type WaitlistAdminStatsDto = WaitlistAdminStatsRecord & {
  snapshotAt: string;
};

function toListItemDto(record: WaitlistAdminListRecord): WaitlistAdminListItemDto {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    registeredAt: record.registeredAt.toISOString(),
    status: record.status,
    eligibilityStatus: record.eligibilityStatus,
    confirmationEmailStatus: record.confirmationEmailStatus,
    confirmationEmailDisplayState: deriveWaitlistConfirmationEmailDisplayState({
      confirmationEmailStatus: record.confirmationEmailStatus,
      confirmationEmailAttempts: record.confirmationEmailAttempts,
      confirmationEmailErrorCode: record.confirmationEmailErrorCode,
    }),
    confirmationEmailAutoRolloutEligible: record.confirmationEmailAutoRolloutEligible,
    confirmationEmailDeliveryStatus: record.confirmationEmailDeliveryStatus,
    confirmationEmailAttempts: record.confirmationEmailAttempts,
    confirmationEmailSentAt: record.confirmationEmailSentAt?.toISOString() ?? null,
  };
}

function retryBlockedState(
  record: WaitlistAdminDetailRecord,
  now: Date,
): { canRetry: boolean; reason: string | null } {
  if (record.confirmationEmailStatus !== "FAILED") {
    return { canRetry: false, reason: null };
  }
  if (
    record.confirmationEmailStatus === "FAILED" &&
    isWaitlistConfirmationEmailAmbiguousErrorCode(record.confirmationEmailErrorCode)
  ) {
    return { canRetry: false, reason: "reconciliation_required" };
  }
  if (
    record.confirmationEmailErrorCode &&
    isWaitlistConfirmationEmailRetryBlockedErrorCode(record.confirmationEmailErrorCode)
  ) {
    if (
      record.confirmationEmailErrorCode === "EMAIL_DELIVERY_IDEMPOTENCY_WINDOW_EXPIRED"
    ) {
      return { canRetry: false, reason: "idempotency_window_expired" };
    }
    if (record.confirmationEmailErrorCode === "EMAIL_DELIVERY_PAYLOAD_MISMATCH") {
      return { canRetry: false, reason: "payload_mismatch" };
    }
    if (record.confirmationEmailErrorCode === "EMAIL_DELIVERY_LEGACY_REVIEW_REQUIRED") {
      return { canRetry: false, reason: "legacy_review_required" };
    }
    return { canRetry: false, reason: "permanently_blocked" };
  }
  if (
    record.confirmationEmailErrorCode === "WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED"
  ) {
    return { canRetry: true, reason: null };
  }
  if (
    record.confirmationEmailFirstSubmittedAt === null ||
    record.confirmationEmailPayloadFingerprint === null
  ) {
    return { canRetry: false, reason: "legacy_review_required" };
  }
  if (
    isWaitlistConfirmationIdempotencyWindowExpired(
      record.confirmationEmailFirstSubmittedAt,
      now,
    )
  ) {
    return { canRetry: false, reason: "idempotency_window_expired" };
  }
  return { canRetry: true, reason: null };
}

function recoveryBlockedState(
  record: WaitlistAdminDetailRecord,
  now: Date,
): { canRecover: boolean; reason: string | null } {
  if (record.confirmationEmailStatus === "SENT") {
    return { canRecover: false, reason: "already_sent" };
  }
  if (record.confirmationEmailStatus === "FAILED") {
    return { canRecover: false, reason: "use_retry_or_reconciliation" };
  }
  const referenceAt =
    record.confirmationEmailStatus === "SENDING"
      ? (record.confirmationEmailLastAttemptAt ?? record.updatedAt)
      : record.updatedAt;
  if (
    now.getTime() - referenceAt.getTime() <
    WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS
  ) {
    return { canRecover: false, reason: "in_progress" };
  }
  return { canRecover: true, reason: null };
}

function toDetailDto(
  record: WaitlistAdminDetailRecord,
  now: Date,
): WaitlistAdminDetailDto {
  const retry = retryBlockedState(record, now);
  const recovery = recoveryBlockedState(record, now);
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    source: record.source,
    registeredAt: record.registeredAt.toISOString(),
    status: record.status,
    eligibilityStatus: record.eligibilityStatus,
    promotionStartsAt: record.promotionStartsAt.toISOString(),
    promotionEndsAt: record.promotionEndsAt.toISOString(),
    promotionPolicyStatus: classifyWaitlistPromotionPolicyStatus({
      promotionStartsAt: record.promotionStartsAt,
      promotionEndsAt: record.promotionEndsAt,
    }),
    confirmationEmailStatus: record.confirmationEmailStatus,
    confirmationEmailDisplayState: deriveWaitlistConfirmationEmailDisplayState({
      confirmationEmailStatus: record.confirmationEmailStatus,
      confirmationEmailAttempts: record.confirmationEmailAttempts,
      confirmationEmailErrorCode: record.confirmationEmailErrorCode,
    }),
    confirmationEmailAutoRolloutEligible: record.confirmationEmailAutoRolloutEligible,
    confirmationEmailFailureClassification: classifyWaitlistConfirmationEmailFailure(
      record.confirmationEmailErrorCode,
    ),
    confirmationEmailAttempts: record.confirmationEmailAttempts,
    confirmationEmailMaxAttempts: 5,
    confirmationEmailLastAttemptAt:
      record.confirmationEmailLastAttemptAt?.toISOString() ?? null,
    confirmationEmailSentAt: record.confirmationEmailSentAt?.toISOString() ?? null,
    confirmationEmailNextAttemptAt:
      record.confirmationEmailNextAttemptAt?.toISOString() ?? null,
    confirmationEmailProviderMessageId: record.confirmationEmailProviderMessageId,
    confirmationEmailErrorCode: record.confirmationEmailErrorCode,
    confirmationEmailErrorMessage: record.confirmationEmailErrorMessage,
    confirmationEmailFirstSubmittedAt:
      record.confirmationEmailFirstSubmittedAt?.toISOString() ?? null,
    confirmationEmailPayloadFingerprint:
      record.confirmationEmailPayloadFingerprint ?? null,
    confirmationEmailDeliveryStatus: record.confirmationEmailDeliveryStatus,
    confirmationEmailLastDeliveryEventAt:
      record.confirmationEmailLastDeliveryEventAt?.toISOString() ?? null,
    confirmationEmailDeliveredAt:
      record.confirmationEmailDeliveredAt?.toISOString() ?? null,
    confirmationEmailCanRetry: retry.canRetry,
    confirmationEmailRetryBlockedReason: retry.reason,
    confirmationEmailCanRecover: recovery.canRecover,
    confirmationEmailRecoveryBlockedReason: recovery.reason,
    reconciliationEvents: record.confirmationReconciliationEvents.map((event) => ({
      ...event,
      createdAt: event.createdAt.toISOString(),
    })),
    confirmationDeliveryEvents: record.confirmationDeliveryEvents.map((event) => ({
      ...event,
      occurredAt: event.occurredAt.toISOString(),
      receivedAt: event.receivedAt.toISOString(),
    })),
  };
}

type DirectEmailRetryDelivery = Pick<
  WaitlistDirectConfirmationEmailDelivery,
  "deliverForRegistrationId"
>;

export class WaitlistAdminService {
  constructor(
    private readonly repository: IWaitlistAdminRepository = waitlistAdminRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly directEmailDelivery: DirectEmailRetryDelivery = waitlistDirectConfirmationEmailDelivery,
  ) {}

  async listRegistrations(query: ListWaitlistRegistrationsQuery): Promise<{
    success: true;
    data: {
      items: WaitlistAdminListItemDto[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const { page, limit, search, status, eligibilityStatus, confirmationEmailStatus } =
      query;
    const result = await this.repository.listRegistrations(page, limit, {
      search,
      status,
      eligibilityStatus,
      confirmationEmailStatus,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
    });

    return {
      success: true,
      data: {
        items: result.items.map(toListItemDto),
        page,
        limit,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / limit)),
      },
    };
  }

  async getRegistration(registrationId: string): Promise<{
    success: true;
    data: WaitlistAdminDetailDto;
  }> {
    const record = await this.repository.findRegistrationById(registrationId);
    if (!record) {
      throw new AppError("Waitlist registration not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
      });
    }
    return { success: true, data: toDetailDto(record, this.now()) };
  }

  async deleteRegistration(registrationId: string): Promise<{
    success: true;
    data: { id: string; deleted: true };
  }> {
    const result = await this.repository.deleteRegistration(registrationId);
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Waitlist registration not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
      });
    }
    if (result.outcome === "BLOCKED_IN_FLIGHT") {
      throw new AppError(
        "A registration with an in-flight confirmation email submission cannot be deleted.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_REGISTRATION_DELETE_BLOCKED,
        },
      );
    }
    if (result.outcome === "BLOCKED_RECONCILIATION") {
      throw new AppError(
        "This registration requires manual reconciliation and cannot be deleted through the ordinary workflow.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_REGISTRATION_DELETE_BLOCKED,
        },
      );
    }
    if (result.outcome === "HAS_RECONCILIATION_HISTORY") {
      throw new AppError(
        "This registration has reconciliation audit history and cannot be deleted.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_REGISTRATION_HAS_RECONCILIATION_HISTORY,
        },
      );
    }
    if (result.outcome === "HAS_CAMPAIGN_RECIPIENTS") {
      throw new AppError(
        "This waitlist registration is linked to a launch campaign and cannot be deleted.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_REGISTRATION_HAS_CAMPAIGN_RECIPIENTS,
        },
      );
    }
    return { success: true, data: { id: registrationId, deleted: true } };
  }

  async retryConfirmationEmail(registrationId: string): Promise<{
    success: true;
    data: {
      id: string;
      confirmationEmailStatus: WaitlistConfirmationRetryRecord["confirmationEmailStatus"];
      confirmationEmailAttempts: number;
      confirmationEmailNextAttemptAt: string | null;
      requeuedCount: 1;
    };
  }> {
    const now = this.now();
    const result = await this.repository.retryFailedConfirmationEmail(
      registrationId,
      now,
    );
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Waitlist registration not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
      });
    }
    if (result.outcome === "NOT_FAILED") {
      throw new AppError("Only failed confirmation emails can be retried.", {
        statusCode: 409,
        code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_NOT_FAILED,
      });
    }
    if (result.outcome === "RECONCILIATION_REQUIRED") {
      throw new AppError(
        "This confirmation email requires manual reconciliation and cannot be retried automatically.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_REQUIRED,
        },
      );
    }
    if (result.outcome === "WINDOW_EXPIRED") {
      throw new AppError(
        "The safe provider idempotency retry window has expired for this confirmation email.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_WINDOW_EXPIRED,
        },
      );
    }
    if (result.outcome === "LEGACY_REVIEW_REQUIRED") {
      throw new AppError(
        "This legacy confirmation job requires owner review before retry.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_LEGACY_REVIEW_REQUIRED,
        },
      );
    }
    if (result.outcome === "RETRY_BLOCKED") {
      throw new AppError(
        "This confirmation email failure cannot be retried through the ordinary workflow.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RETRY_BLOCKED,
        },
      );
    }

    // Direct-delivery architecture has no background confirmation worker.
    // Perform the authorized single retry attempt on the request path, after
    // the atomic FAILED -> PENDING reset has committed. The delivery service
    // preserves provider idempotency and persists the truthful outcome.
    try {
      await this.directEmailDelivery.deliverForRegistrationId(result.registration.id);
    } catch (error) {
      logger.error(
        {
          registrationId: result.registration.id,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_admin_confirmation_email_retry_delivery_failed",
      );
    }

    let observedStatus = result.registration.confirmationEmailStatus;
    let observedAttempts = result.registration.confirmationEmailAttempts;
    let observedNextAttemptAt = result.registration.confirmationEmailNextAttemptAt;
    try {
      const latest = await this.repository.findRegistrationById(result.registration.id);
      if (latest) {
        observedStatus = latest.confirmationEmailStatus;
        observedAttempts = latest.confirmationEmailAttempts;
        observedNextAttemptAt = latest.confirmationEmailNextAttemptAt;
      }
    } catch (error) {
      logger.error(
        {
          registrationId: result.registration.id,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_admin_confirmation_email_retry_refresh_failed",
      );
    }

    return {
      success: true,
      data: {
        id: result.registration.id,
        confirmationEmailStatus: observedStatus,
        confirmationEmailAttempts: observedAttempts,
        confirmationEmailNextAttemptAt: observedNextAttemptAt?.toISOString() ?? null,
        requeuedCount: 1,
      },
    };
  }

  async recoverConfirmationEmail(
    registrationId: string,
    actorUserId: string,
  ): Promise<{
    success: true;
    data: {
      id: string;
      confirmationEmailStatus: WaitlistConfirmationRetryRecord["confirmationEmailStatus"];
      confirmationEmailAttempts: number;
      confirmationEmailNextAttemptAt: string | null;
      confirmationEmailErrorCode: string | null;
      recoveryOutcome:
        "DELIVERY_ATTEMPTED" | "AMBIGUOUS_MARKED" | "ACTION_REQUIRED_MARKED";
      requeuedCount: number;
    };
  }> {
    const now = this.now();
    const result = await this.repository.recoverConfirmationEmail(registrationId, now);
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Waitlist registration not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
      });
    }
    if (result.outcome === "NOT_RECOVERABLE") {
      if (result.reason === "IN_PROGRESS") {
        throw new AppError(
          "This confirmation email attempt is still within the active recovery window. Wait at least five minutes after the last activity before retrying recovery.",
          {
            statusCode: 409,
            code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS,
          },
        );
      }
      const message =
        result.reason === "ALREADY_SENT"
          ? "Confirmation email was already accepted by the provider; no recovery resend is allowed."
          : "This confirmation email is already FAILED; use the retry or reconciliation workflow appropriate to its error code.";
      throw new AppError(message, {
        statusCode: 409,
        code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_NOT_AVAILABLE,
      });
    }

    const recoveryOutcome =
      result.outcome === "RECOVERED"
        ? "DELIVERY_ATTEMPTED"
        : result.outcome === "MARKED_AMBIGUOUS"
          ? "AMBIGUOUS_MARKED"
          : "ACTION_REQUIRED_MARKED";

    if (result.outcome === "RECOVERED") {
      try {
        await this.directEmailDelivery.deliverForRegistrationId(result.registration.id);
      } catch (error) {
        logger.error(
          {
            registrationId: result.registration.id,
            actorUserId,
            err: error instanceof Error ? error.message : "unknown",
          },
          "waitlist_admin_confirmation_email_recovery_delivery_failed",
        );
      }
    }

    let observedStatus = result.registration.confirmationEmailStatus;
    let observedAttempts = result.registration.confirmationEmailAttempts;
    let observedNextAttemptAt = result.registration.confirmationEmailNextAttemptAt;
    let observedErrorCode = result.registration.confirmationEmailErrorCode;
    try {
      const refreshed = await this.repository.findRegistrationById(registrationId);
      if (refreshed) {
        observedStatus = refreshed.confirmationEmailStatus;
        observedAttempts = refreshed.confirmationEmailAttempts;
        observedNextAttemptAt = refreshed.confirmationEmailNextAttemptAt;
        observedErrorCode = refreshed.confirmationEmailErrorCode;
      }
    } catch (error) {
      logger.error(
        {
          registrationId,
          actorUserId,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_admin_confirmation_email_recovery_refresh_failed",
      );
    }

    logger.info(
      {
        registrationId,
        actorUserId,
        recoveryOutcome,
        status: observedStatus,
        mode: result.outcome === "RECOVERED" ? result.mode : null,
      },
      "waitlist_admin_confirmation_email_recovery",
    );

    return {
      success: true,
      data: {
        id: result.registration.id,
        confirmationEmailStatus: observedStatus,
        confirmationEmailAttempts: observedAttempts,
        confirmationEmailNextAttemptAt: observedNextAttemptAt?.toISOString() ?? null,
        confirmationEmailErrorCode: observedErrorCode,
        recoveryOutcome,
        requeuedCount: result.outcome === "RECOVERED" ? 1 : 0,
      },
    };
  }

  async resolveReconciliation(
    registrationId: string,
    actorUserId: string,
    body: ResolveWaitlistReconciliationBody,
  ): Promise<{
    success: true;
    data: {
      event: WaitlistReconciliationEventDto;
      registration: {
        id: string;
        confirmationEmailStatus: WaitlistConfirmationRetryRecord["confirmationEmailStatus"];
        confirmationEmailErrorCode: string | null;
        confirmationEmailProviderMessageId: string | null;
      };
    };
  }> {
    const result = await this.repository.resolveReconciliation({
      registrationId,
      actorUserId,
      action: body.action,
      reason: body.reason,
      providerMessageId: body.providerMessageId ?? null,
      now: this.now(),
    });
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Waitlist registration not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
      });
    }
    if (result.outcome === "NOT_RECONCILIATION_REQUIRED") {
      throw new AppError(
        "This confirmation job is not in reconciliation-required state.",
        {
          statusCode: 409,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_NOT_REQUIRED,
        },
      );
    }
    if (result.outcome === "EVIDENCE_REQUIRED") {
      throw new AppError(
        "Authoritative provider evidence (including provider message ID for acceptance) is required for this reconciliation action.",
        {
          statusCode: 400,
          code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_EVIDENCE_REQUIRED,
        },
      );
    }
    return {
      success: true,
      data: {
        event: {
          ...result.event,
          createdAt: result.event.createdAt.toISOString(),
        },
        registration: result.registration,
      },
    };
  }

  async listUnmatchedDeliveryEvents(query: { page: number; limit: number }): Promise<{
    success: true;
    data: {
      items: UnmatchedWaitlistDeliveryEventDto[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const result = await this.repository.listUnmatchedDeliveryEvents(
      query.page,
      query.limit,
    );
    return {
      success: true,
      data: {
        items: result.items.map((event) => ({
          ...event,
          occurredAt: event.occurredAt.toISOString(),
          receivedAt: event.receivedAt.toISOString(),
        })),
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / query.limit)),
      },
    };
  }

  async getStats(): Promise<{
    success: true;
    data: WaitlistAdminStatsDto;
  }> {
    const stats = await this.repository.getStats({
      cutoffAt: resolveWaitlistRegistrationCutoffAt(),
    });
    return {
      success: true,
      data: {
        ...stats,
        snapshotAt: this.now().toISOString(),
      },
    };
  }
}

export const waitlistAdminService = new WaitlistAdminService();
