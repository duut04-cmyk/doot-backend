import {
  Prisma,
  type WaitlistConfirmationReconciliationAction,
  type WaitlistEligibilityStatus,
  type WaitlistEmailDeliveryStatus,
  type WaitlistRegistrationStatus,
} from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
  buildWaitlistConfirmationEmailFailureMessage,
  isWaitlistConfirmationEmailActionRequiredErrorCode,
  isWaitlistConfirmationEmailAmbiguousErrorCode,
  isWaitlistConfirmationEmailRetryBlockedErrorCode,
} from "./waitlist.confirmation-email.failures.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS,
  isWaitlistConfirmationIdempotencyWindowExpired,
} from "./waitlist.confirmation-email.policy.js";
import { reconcileUnmatchedWaitlistDeliveryEventsForRegistration } from "./waitlist.webhook.repository.js";

function prismaErrorCode(error: unknown): string | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
  ) {
    return (error as { code: string }).code;
  }
  return null;
}

export type WaitlistRegistrationListFilters = {
  search?: string;
  status?: WaitlistRegistrationStatus;
  eligibilityStatus?: WaitlistEligibilityStatus;
  confirmationEmailStatus?: WaitlistEmailDeliveryStatus;
  from?: Date;
  to?: Date;
};

const listRegistrationSelect = {
  id: true,
  name: true,
  email: true,
  registeredAt: true,
  status: true,
  eligibilityStatus: true,
  confirmationEmailStatus: true,
  confirmationEmailDeliveryStatus: true,
  confirmationEmailAttempts: true,
  confirmationEmailSentAt: true,
  confirmationEmailErrorCode: true,
  confirmationEmailFirstSubmittedAt: true,
  confirmationEmailPayloadFingerprint: true,
  confirmationEmailAutoRolloutEligible: true,
} as const;

const detailRegistrationSelect = {
  id: true,
  name: true,
  email: true,
  source: true,
  registeredAt: true,
  status: true,
  eligibilityStatus: true,
  promotionStartsAt: true,
  promotionEndsAt: true,
  confirmationEmailStatus: true,
  confirmationEmailAttempts: true,
  confirmationEmailLastAttemptAt: true,
  confirmationEmailSentAt: true,
  confirmationEmailNextAttemptAt: true,
  confirmationEmailProviderMessageId: true,
  confirmationEmailErrorCode: true,
  confirmationEmailErrorMessage: true,
  confirmationEmailFirstSubmittedAt: true,
  confirmationEmailPayloadFingerprint: true,
  confirmationEmailAutoRolloutEligible: true,
  confirmationEmailDeliveryStatus: true,
  confirmationEmailLastDeliveryEventAt: true,
  confirmationEmailDeliveredAt: true,
  updatedAt: true,
  confirmationReconciliationEvents: {
    orderBy: { createdAt: "asc" as const },
    select: {
      id: true,
      action: true,
      actorUserId: true,
      reason: true,
      previousStatus: true,
      previousErrorCode: true,
      providerMessageId: true,
      resultingStatus: true,
      resultingErrorCode: true,
      createdAt: true,
    },
  },
  confirmationDeliveryEvents: {
    orderBy: { occurredAt: "desc" as const },
    take: 10,
    select: {
      id: true,
      svixId: true,
      eventType: true,
      providerEmailId: true,
      occurredAt: true,
      receivedAt: true,
      applied: true,
      resultingDeliveryStatus: true,
    },
  },
} as const;

export type WaitlistAdminListRecord = Prisma.WaitlistRegistrationGetPayload<{
  select: typeof listRegistrationSelect;
}>;

export type WaitlistAdminDetailRecord = Prisma.WaitlistRegistrationGetPayload<{
  select: typeof detailRegistrationSelect;
}>;

export type WaitlistAdminStatsRecord = {
  totalRegistrations: number;
  eligibleRegistrations: number;
  ineligibleRegistrations: number;
  afterCutoffRegistrations: number;
  unsubscribedRegistrations: number;
  confirmationEmailPending: number;
  confirmationEmailSending: number;
  confirmationEmailSent: number;
  confirmationEmailFailed: number;
};

const retryConfirmationSelect = {
  id: true,
  confirmationEmailStatus: true,
  confirmationEmailAttempts: true,
  confirmationEmailNextAttemptAt: true,
  confirmationEmailErrorCode: true,
  confirmationEmailFirstSubmittedAt: true,
  confirmationEmailPayloadFingerprint: true,
  confirmationEmailProviderMessageId: true,
} as const;

export type WaitlistConfirmationRetryRecord = Prisma.WaitlistRegistrationGetPayload<{
  select: typeof retryConfirmationSelect;
}>;

const recoverConfirmationSelect = {
  id: true,
  confirmationEmailStatus: true,
  confirmationEmailAttempts: true,
  confirmationEmailNextAttemptAt: true,
  confirmationEmailErrorCode: true,
  confirmationEmailFirstSubmittedAt: true,
  confirmationEmailPayloadFingerprint: true,
  confirmationEmailProviderMessageId: true,
  confirmationEmailLastAttemptAt: true,
  confirmationEmailSentAt: true,
  confirmationEmailClaimToken: true,
  updatedAt: true,
} as const;

export type WaitlistConfirmationRecoveryRecord = Prisma.WaitlistRegistrationGetPayload<{
  select: typeof recoverConfirmationSelect;
}>;

export type WaitlistConfirmationRecoveryMode =
  "PRE_SUBMISSION" | "PRIOR_SUBMISSION_WITHIN_WINDOW";

export type WaitlistConfirmationRecoveryNotAvailableReason =
  "ALREADY_SENT" | "FAILED_REQUIRES_RETRY_OR_RECONCILIATION" | "IN_PROGRESS";

export type RecoverWaitlistConfirmationEmailResult =
  | {
      outcome: "RECOVERED";
      mode: WaitlistConfirmationRecoveryMode;
      registration: WaitlistConfirmationRecoveryRecord;
    }
  | {
      outcome: "MARKED_AMBIGUOUS";
      registration: WaitlistConfirmationRecoveryRecord;
    }
  | {
      outcome: "MARKED_ACTION_REQUIRED";
      registration: WaitlistConfirmationRecoveryRecord;
    }
  | {
      outcome: "NOT_RECOVERABLE";
      reason: WaitlistConfirmationRecoveryNotAvailableReason;
      registration: WaitlistConfirmationRecoveryRecord;
    }
  | { outcome: "NOT_FOUND" };

export type RetryWaitlistConfirmationEmailResult =
  | {
      outcome: "RETRIED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 1;
    }
  | {
      outcome: "NOT_FAILED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 0;
    }
  | {
      outcome: "RECONCILIATION_REQUIRED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 0;
    }
  | {
      outcome: "WINDOW_EXPIRED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 0;
    }
  | {
      outcome: "LEGACY_REVIEW_REQUIRED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 0;
    }
  | {
      outcome: "RETRY_BLOCKED";
      registration: WaitlistConfirmationRetryRecord;
      requeuedCount: 0;
    }
  | { outcome: "NOT_FOUND" };

export type DeleteWaitlistRegistrationResult =
  | { outcome: "DELETED" }
  | { outcome: "NOT_FOUND" }
  | { outcome: "HAS_CAMPAIGN_RECIPIENTS" }
  | { outcome: "HAS_RECONCILIATION_HISTORY" }
  | { outcome: "BLOCKED_IN_FLIGHT" }
  | { outcome: "BLOCKED_RECONCILIATION" };

export type ResolveWaitlistReconciliationInput = {
  registrationId: string;
  actorUserId: string;
  action: WaitlistConfirmationReconciliationAction;
  reason: string;
  providerMessageId?: string | null;
  now: Date;
};

export type UnmatchedWaitlistDeliveryEventRecord = {
  id: string;
  eventType: string;
  providerEmailId: string | null;
  occurredAt: Date;
  receivedAt: Date;
};

export type WaitlistReconciliationEventRecord = {
  id: string;
  registrationId: string;
  action: WaitlistConfirmationReconciliationAction;
  actorUserId: string;
  reason: string;
  previousStatus: WaitlistEmailDeliveryStatus;
  previousErrorCode: string | null;
  providerMessageId: string | null;
  resultingStatus: WaitlistEmailDeliveryStatus;
  resultingErrorCode: string | null;
  createdAt: Date;
};

export type ResolveWaitlistReconciliationResult =
  | {
      outcome: "RESOLVED";
      event: WaitlistReconciliationEventRecord;
      registration: {
        id: string;
        confirmationEmailStatus: WaitlistEmailDeliveryStatus;
        confirmationEmailErrorCode: string | null;
        confirmationEmailProviderMessageId: string | null;
      };
    }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_RECONCILIATION_REQUIRED" }
  | { outcome: "EVIDENCE_REQUIRED" };

export interface IWaitlistAdminRepository {
  listRegistrations(
    page: number,
    limit: number,
    filters: WaitlistRegistrationListFilters,
  ): Promise<{ items: WaitlistAdminListRecord[]; total: number }>;
  findRegistrationById(id: string): Promise<WaitlistAdminDetailRecord | null>;
  getStats(input: { cutoffAt: Date }): Promise<WaitlistAdminStatsRecord>;
  retryFailedConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RetryWaitlistConfirmationEmailResult>;
  recoverConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RecoverWaitlistConfirmationEmailResult>;
  deleteRegistration(registrationId: string): Promise<DeleteWaitlistRegistrationResult>;
  resolveReconciliation(
    input: ResolveWaitlistReconciliationInput,
  ): Promise<ResolveWaitlistReconciliationResult>;
  listUnmatchedDeliveryEvents(
    page: number,
    limit: number,
  ): Promise<{ items: UnmatchedWaitlistDeliveryEventRecord[]; total: number }>;
}

function buildRegistrationWhere(
  filters: WaitlistRegistrationListFilters,
): Prisma.WaitlistRegistrationWhereInput {
  const where: Prisma.WaitlistRegistrationWhereInput = {};

  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.eligibilityStatus) {
    where.eligibilityStatus = filters.eligibilityStatus;
  }
  if (filters.confirmationEmailStatus) {
    where.confirmationEmailStatus = filters.confirmationEmailStatus;
  }
  if (filters.from || filters.to) {
    where.registeredAt = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }
  if (filters.search) {
    where.OR = [
      { name: { contains: filters.search, mode: "insensitive" } },
      { email: { contains: filters.search, mode: "insensitive" } },
    ];
  }
  return where;
}

function isReconciliationRequiredRow(input: {
  confirmationEmailStatus: WaitlistEmailDeliveryStatus;
  confirmationEmailErrorCode: string | null;
}): boolean {
  return (
    input.confirmationEmailStatus === "FAILED" &&
    isWaitlistConfirmationEmailAmbiguousErrorCode(input.confirmationEmailErrorCode)
  );
}

export class PrismaWaitlistAdminRepository implements IWaitlistAdminRepository {
  async listRegistrations(
    page: number,
    limit: number,
    filters: WaitlistRegistrationListFilters,
  ): Promise<{ items: WaitlistAdminListRecord[]; total: number }> {
    const prisma = getPrismaClient();
    const where = buildRegistrationWhere(filters);
    const [total, items] = await Promise.all([
      prisma.waitlistRegistration.count({ where }),
      prisma.waitlistRegistration.findMany({
        where,
        select: listRegistrationSelect,
        orderBy: [{ registeredAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { items, total };
  }

  async findRegistrationById(id: string): Promise<WaitlistAdminDetailRecord | null> {
    return getPrismaClient().waitlistRegistration.findUnique({
      where: { id },
      select: detailRegistrationSelect,
    });
  }

  async retryFailedConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RetryWaitlistConfirmationEmailResult> {
    const prisma = getPrismaClient();
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "WaitlistRegistration" WHERE id = ${registrationId}::uuid FOR UPDATE`;
      const registration = await tx.waitlistRegistration.findUnique({
        where: { id: registrationId },
        select: retryConfirmationSelect,
      });
      if (!registration) return { outcome: "NOT_FOUND" };
      if (registration.confirmationEmailStatus !== "FAILED") {
        return { outcome: "NOT_FAILED", registration, requeuedCount: 0 };
      }
      if (isReconciliationRequiredRow(registration)) {
        return { outcome: "RECONCILIATION_REQUIRED", registration, requeuedCount: 0 };
      }
      if (
        registration.confirmationEmailErrorCode &&
        isWaitlistConfirmationEmailRetryBlockedErrorCode(
          registration.confirmationEmailErrorCode,
        )
      ) {
        if (
          registration.confirmationEmailErrorCode ===
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED
        ) {
          return { outcome: "WINDOW_EXPIRED", registration, requeuedCount: 0 };
        }
        if (
          registration.confirmationEmailErrorCode ===
            WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED ||
          registration.confirmationEmailErrorCode ===
            WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH
        ) {
          return {
            outcome: "LEGACY_REVIEW_REQUIRED",
            registration,
            requeuedCount: 0,
          };
        }
        return { outcome: "RETRY_BLOCKED", registration, requeuedCount: 0 };
      }
      if (
        registration.confirmationEmailErrorCode !==
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED &&
        (registration.confirmationEmailFirstSubmittedAt === null ||
          registration.confirmationEmailPayloadFingerprint === null)
      ) {
        return { outcome: "LEGACY_REVIEW_REQUIRED", registration, requeuedCount: 0 };
      }
      if (
        registration.confirmationEmailFirstSubmittedAt !== null &&
        isWaitlistConfirmationIdempotencyWindowExpired(
          registration.confirmationEmailFirstSubmittedAt,
          now,
        )
      ) {
        return { outcome: "WINDOW_EXPIRED", registration, requeuedCount: 0 };
      }

      const updated = await tx.waitlistRegistration.update({
        where: { id: registrationId },
        data: {
          confirmationEmailStatus: "PENDING",
          confirmationEmailAttempts: 0,
          confirmationEmailNextAttemptAt: now,
          confirmationEmailClaimToken: null,
          confirmationEmailProviderMessageId: null,
          confirmationEmailSentAt: null,
          confirmationEmailErrorCode: null,
          confirmationEmailErrorMessage: null,
          updatedAt: now,
        },
        select: retryConfirmationSelect,
      });
      return { outcome: "RETRIED", registration: updated, requeuedCount: 1 };
    });
  }

  async recoverConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RecoverWaitlistConfirmationEmailResult> {
    const prisma = getPrismaClient();
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "WaitlistRegistration" WHERE id = ${registrationId}::uuid FOR UPDATE`;
      const registration = await tx.waitlistRegistration.findUnique({
        where: { id: registrationId },
        select: recoverConfirmationSelect,
      });
      if (!registration) return { outcome: "NOT_FOUND" as const };

      if (registration.confirmationEmailStatus === "SENT") {
        return {
          outcome: "NOT_RECOVERABLE" as const,
          reason: "ALREADY_SENT" as const,
          registration,
        };
      }
      if (registration.confirmationEmailStatus === "FAILED") {
        return {
          outcome: "NOT_RECOVERABLE" as const,
          reason: "FAILED_REQUIRES_RETRY_OR_RECONCILIATION" as const,
          registration,
        };
      }

      const hasFirstSubmitted = registration.confirmationEmailFirstSubmittedAt !== null;
      const hasPayloadFingerprint =
        registration.confirmationEmailPayloadFingerprint !== null;

      if (registration.confirmationEmailStatus === "SENDING") {
        const lastAttemptAt =
          registration.confirmationEmailLastAttemptAt ?? registration.updatedAt;
        if (
          now.getTime() - lastAttemptAt.getTime() <
          WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS
        ) {
          return {
            outcome: "NOT_RECOVERABLE" as const,
            reason: "IN_PROGRESS" as const,
            registration,
          };
        }
        const preSubmissionSafe =
          !hasFirstSubmitted &&
          !hasPayloadFingerprint &&
          (registration.confirmationEmailErrorCode === null ||
            registration.confirmationEmailErrorCode ===
              WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE);
        if (preSubmissionSafe) {
          const staleCode = WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE;
          const updated = await tx.waitlistRegistration.update({
            where: { id: registrationId },
            data: {
              confirmationEmailStatus: "PENDING",
              confirmationEmailNextAttemptAt: now,
              confirmationEmailClaimToken: null,
              confirmationEmailErrorCode: staleCode,
              confirmationEmailErrorMessage:
                buildWaitlistConfirmationEmailFailureMessage(staleCode),
              updatedAt: now,
            },
            select: recoverConfirmationSelect,
          });
          return {
            outcome: "RECOVERED" as const,
            mode: "PRE_SUBMISSION" as const,
            registration: updated,
          };
        }
        const interruptedCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS;
        const updated = await tx.waitlistRegistration.update({
          where: { id: registrationId },
          data: {
            confirmationEmailStatus: "FAILED",
            confirmationEmailNextAttemptAt: null,
            confirmationEmailClaimToken: null,
            confirmationEmailErrorCode: interruptedCode,
            confirmationEmailErrorMessage:
              buildWaitlistConfirmationEmailFailureMessage(interruptedCode),
            updatedAt: now,
          },
          select: recoverConfirmationSelect,
        });
        return { outcome: "MARKED_AMBIGUOUS" as const, registration: updated };
      }

      // PENDING: updatedAt tracks the latest state change/request boundary so
      // recovery cannot race a live registration/retry request.
      if (
        now.getTime() - registration.updatedAt.getTime() <
        WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS
      ) {
        return {
          outcome: "NOT_RECOVERABLE" as const,
          reason: "IN_PROGRESS" as const,
          registration,
        };
      }

      if (!hasFirstSubmitted && !hasPayloadFingerprint) {
        const safePreSubmission =
          registration.confirmationEmailAttempts === 0 ||
          registration.confirmationEmailErrorCode ===
            WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE;
        if (safePreSubmission) {
          const staleCode = WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE;
          const updated = await tx.waitlistRegistration.update({
            where: { id: registrationId },
            data: {
              confirmationEmailStatus: "PENDING",
              confirmationEmailNextAttemptAt: now,
              confirmationEmailClaimToken: null,
              confirmationEmailErrorCode: staleCode,
              confirmationEmailErrorMessage:
                buildWaitlistConfirmationEmailFailureMessage(staleCode),
              updatedAt: now,
            },
            select: recoverConfirmationSelect,
          });
          return {
            outcome: "RECOVERED" as const,
            mode: "PRE_SUBMISSION" as const,
            registration: updated,
          };
        }
        const legacyCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED;
        const updated = await tx.waitlistRegistration.update({
          where: { id: registrationId },
          data: {
            confirmationEmailStatus: "FAILED",
            confirmationEmailNextAttemptAt: null,
            confirmationEmailClaimToken: null,
            confirmationEmailErrorCode: legacyCode,
            confirmationEmailErrorMessage:
              buildWaitlistConfirmationEmailFailureMessage(legacyCode),
            updatedAt: now,
          },
          select: recoverConfirmationSelect,
        });
        return { outcome: "MARKED_ACTION_REQUIRED" as const, registration: updated };
      }

      if (hasFirstSubmitted !== hasPayloadFingerprint) {
        const legacyCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED;
        const updated = await tx.waitlistRegistration.update({
          where: { id: registrationId },
          data: {
            confirmationEmailStatus: "FAILED",
            confirmationEmailNextAttemptAt: null,
            confirmationEmailClaimToken: null,
            confirmationEmailErrorCode: legacyCode,
            confirmationEmailErrorMessage:
              buildWaitlistConfirmationEmailFailureMessage(legacyCode),
            updatedAt: now,
          },
          select: recoverConfirmationSelect,
        });
        return { outcome: "MARKED_ACTION_REQUIRED" as const, registration: updated };
      }

      if (
        isWaitlistConfirmationIdempotencyWindowExpired(
          registration.confirmationEmailFirstSubmittedAt,
          now,
        )
      ) {
        const expiredCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED;
        const updated = await tx.waitlistRegistration.update({
          where: { id: registrationId },
          data: {
            confirmationEmailStatus: "FAILED",
            confirmationEmailNextAttemptAt: null,
            confirmationEmailClaimToken: null,
            confirmationEmailErrorCode: expiredCode,
            confirmationEmailErrorMessage:
              buildWaitlistConfirmationEmailFailureMessage(expiredCode),
            updatedAt: now,
          },
          select: recoverConfirmationSelect,
        });
        return { outcome: "MARKED_ACTION_REQUIRED" as const, registration: updated };
      }

      const updated = await tx.waitlistRegistration.update({
        where: { id: registrationId },
        data: {
          confirmationEmailStatus: "PENDING",
          confirmationEmailNextAttemptAt: now,
          confirmationEmailClaimToken: null,
          confirmationEmailErrorCode: null,
          confirmationEmailErrorMessage: null,
          updatedAt: now,
        },
        select: recoverConfirmationSelect,
      });
      return {
        outcome: "RECOVERED" as const,
        mode: "PRIOR_SUBMISSION_WITHIN_WINDOW" as const,
        registration: updated,
      };
    });
  }

  async deleteRegistration(
    registrationId: string,
  ): Promise<DeleteWaitlistRegistrationResult> {
    const prisma = getPrismaClient();
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM "WaitlistRegistration" WHERE id = ${registrationId}::uuid FOR UPDATE`;
        const row = await tx.waitlistRegistration.findUnique({
          where: { id: registrationId },
          select: {
            id: true,
            confirmationEmailStatus: true,
            confirmationEmailErrorCode: true,
            confirmationEmailAttempts: true,
            confirmationEmailFirstSubmittedAt: true,
            confirmationEmailPayloadFingerprint: true,
          },
        });
        if (!row) return { outcome: "NOT_FOUND" };
        if (row.confirmationEmailStatus === "SENDING") {
          return { outcome: "BLOCKED_IN_FLIGHT" };
        }
        if (
          isReconciliationRequiredRow(row) ||
          isWaitlistConfirmationEmailActionRequiredErrorCode(
            row.confirmationEmailErrorCode,
          ) ||
          isWaitlistConfirmationEmailRetryBlockedErrorCode(
            row.confirmationEmailErrorCode,
          ) ||
          ((row.confirmationEmailStatus === "FAILED" ||
            row.confirmationEmailAttempts > 0) &&
            (row.confirmationEmailFirstSubmittedAt === null ||
              row.confirmationEmailPayloadFingerprint === null))
        ) {
          return { outcome: "BLOCKED_RECONCILIATION" };
        }
        const campaignCount = await tx.launchCampaignRecipient.count({
          where: { waitlistRegistrationId: registrationId },
        });
        if (campaignCount > 0) return { outcome: "HAS_CAMPAIGN_RECIPIENTS" };
        const reconciliationCount =
          await tx.waitlistConfirmationReconciliationEvent.count({
            where: { registrationId },
          });
        if (reconciliationCount > 0) return { outcome: "HAS_RECONCILIATION_HISTORY" };
        await tx.waitlistRegistration.delete({ where: { id: registrationId } });
        return { outcome: "DELETED" };
      });
    } catch (error) {
      const code = prismaErrorCode(error);
      if (code === "P2025") return { outcome: "NOT_FOUND" };
      if (code === "P2003" || code === "P2014") {
        return { outcome: "HAS_CAMPAIGN_RECIPIENTS" };
      }
      throw error;
    }
  }

  async resolveReconciliation(
    input: ResolveWaitlistReconciliationInput,
  ): Promise<ResolveWaitlistReconciliationResult> {
    const prisma = getPrismaClient();
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM "WaitlistRegistration" WHERE id = ${input.registrationId}::uuid FOR UPDATE`;
      const row = await tx.waitlistRegistration.findUnique({
        where: { id: input.registrationId },
        select: {
          id: true,
          confirmationEmailStatus: true,
          confirmationEmailErrorCode: true,
          confirmationEmailProviderMessageId: true,
          confirmationEmailSentAt: true,
          confirmationEmailDeliveryStatus: true,
        },
      });
      if (!row) return { outcome: "NOT_FOUND" };
      if (!isReconciliationRequiredRow(row)) {
        return { outcome: "NOT_RECONCILIATION_REQUIRED" };
      }

      const effectiveProviderMessageId =
        input.providerMessageId?.trim() ||
        row.confirmationEmailProviderMessageId ||
        null;
      let resultingStatus: WaitlistEmailDeliveryStatus = row.confirmationEmailStatus;
      let resultingErrorCode: string | null = row.confirmationEmailErrorCode;
      let updateData: Prisma.WaitlistRegistrationUpdateInput | null = null;

      if (input.action === "CONFIRM_PROVIDER_ACCEPTED") {
        if (!effectiveProviderMessageId) return { outcome: "EVIDENCE_REQUIRED" };
        resultingStatus = "SENT";
        resultingErrorCode = null;
        updateData = {
          confirmationEmailStatus: "SENT",
          confirmationEmailSentAt: row.confirmationEmailSentAt ?? input.now,
          confirmationEmailNextAttemptAt: null,
          confirmationEmailProviderMessageId: effectiveProviderMessageId,
          confirmationEmailClaimToken: null,
          confirmationEmailErrorCode: null,
          confirmationEmailErrorMessage: null,
          ...(row.confirmationEmailDeliveryStatus === "UNKNOWN"
            ? { confirmationEmailDeliveryStatus: "ACCEPTED" }
            : {}),
        };
      } else if (input.action === "CONFIRM_NOT_ACCEPTED") {
        if (row.confirmationEmailProviderMessageId || input.providerMessageId) {
          return { outcome: "EVIDENCE_REQUIRED" };
        }
        resultingStatus = "FAILED";
        resultingErrorCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.NOT_ACCEPTED_CONFIRMED;
        updateData = {
          confirmationEmailStatus: "FAILED",
          confirmationEmailNextAttemptAt: null,
          confirmationEmailProviderMessageId: null,
          confirmationEmailSentAt: null,
          confirmationEmailClaimToken: null,
          confirmationEmailErrorCode: resultingErrorCode,
          confirmationEmailErrorMessage:
            buildWaitlistConfirmationEmailFailureMessage(resultingErrorCode),
        };
      }

      if (updateData) {
        await tx.waitlistRegistration.update({
          where: { id: input.registrationId },
          data: updateData,
        });
      }
      if (input.action === "CONFIRM_PROVIDER_ACCEPTED" && effectiveProviderMessageId) {
        await reconcileUnmatchedWaitlistDeliveryEventsForRegistration(
          tx,
          input.registrationId,
          effectiveProviderMessageId,
        );
      }

      const event = await tx.waitlistConfirmationReconciliationEvent.create({
        data: {
          registrationId: input.registrationId,
          action: input.action,
          actorUserId: input.actorUserId,
          reason: input.reason,
          previousStatus: row.confirmationEmailStatus,
          previousErrorCode: row.confirmationEmailErrorCode,
          providerMessageId: effectiveProviderMessageId,
          resultingStatus,
          resultingErrorCode,
          createdAt: input.now,
        },
      });
      const latest = await tx.waitlistRegistration.findUniqueOrThrow({
        where: { id: input.registrationId },
        select: {
          id: true,
          confirmationEmailStatus: true,
          confirmationEmailErrorCode: true,
          confirmationEmailProviderMessageId: true,
        },
      });
      return {
        outcome: "RESOLVED",
        event,
        registration: latest,
      };
    });
  }

  async listUnmatchedDeliveryEvents(
    page: number,
    limit: number,
  ): Promise<{ items: UnmatchedWaitlistDeliveryEventRecord[]; total: number }> {
    const prisma = getPrismaClient();
    const where = {
      registrationId: null,
      providerEmailId: { not: null },
    } as const;
    const [total, items] = await Promise.all([
      prisma.waitlistConfirmationDeliveryEvent.count({ where }),
      prisma.waitlistConfirmationDeliveryEvent.findMany({
        where,
        select: {
          id: true,
          eventType: true,
          providerEmailId: true,
          occurredAt: true,
          receivedAt: true,
        },
        orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { items, total };
  }

  async getStats(input: { cutoffAt: Date }): Promise<WaitlistAdminStatsRecord> {
    const prisma = getPrismaClient();
    const [groups, afterCutoffRegistrations] = await prisma.$transaction(
      async (tx) => {
        const grouped = await tx.waitlistRegistration.groupBy({
          by: ["status", "eligibilityStatus", "confirmationEmailStatus"],
          _count: { _all: true },
        });
        const afterCutoff = await tx.waitlistRegistration.count({
          where: { registeredAt: { gt: input.cutoffAt } },
        });
        return [grouped, afterCutoff] as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const stats: WaitlistAdminStatsRecord = {
      totalRegistrations: 0,
      eligibleRegistrations: 0,
      ineligibleRegistrations: 0,
      afterCutoffRegistrations,
      unsubscribedRegistrations: 0,
      confirmationEmailPending: 0,
      confirmationEmailSending: 0,
      confirmationEmailSent: 0,
      confirmationEmailFailed: 0,
    };

    for (const row of groups) {
      const count = row._count._all;
      stats.totalRegistrations += count;
      if (row.status === "UNSUBSCRIBED") {
        stats.unsubscribedRegistrations += count;
      }
      if (row.eligibilityStatus === "ELIGIBLE") {
        stats.eligibleRegistrations += count;
      } else {
        stats.ineligibleRegistrations += count;
      }
      switch (row.confirmationEmailStatus) {
        case "PENDING":
          stats.confirmationEmailPending += count;
          break;
        case "SENDING":
          stats.confirmationEmailSending += count;
          break;
        case "SENT":
          stats.confirmationEmailSent += count;
          break;
        case "FAILED":
          stats.confirmationEmailFailed += count;
          break;
      }
    }

    return stats;
  }
}

export const waitlistAdminRepository = new PrismaWaitlistAdminRepository();
