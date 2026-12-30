import { randomUUID } from "node:crypto";
import type { WaitlistRegistration } from "@prisma/client";
import type {
  IWaitlistAdminRepository,
  DeleteWaitlistRegistrationResult,
  RecoverWaitlistConfirmationEmailResult,
  RetryWaitlistConfirmationEmailResult,
  WaitlistAdminDetailRecord,
  WaitlistAdminListRecord,
  WaitlistAdminStatsRecord,
  WaitlistRegistrationListFilters,
} from "../../src/modules/waitlist/waitlist.admin.repository.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
  buildWaitlistConfirmationEmailFailureMessage,
  isWaitlistConfirmationEmailAmbiguousErrorCode,
} from "../../src/modules/waitlist/waitlist.confirmation-email.failures.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS,
  isWaitlistConfirmationIdempotencyWindowExpired,
} from "../../src/modules/waitlist/waitlist.confirmation-email.policy.js";
import { normalizeWaitlistEmail } from "../../src/modules/waitlist/waitlist.policy.js";
import {
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
} from "../../src/modules/waitlist/waitlist.constants.js";

export function makeWaitlistRegistrationRecord(
  overrides: Partial<WaitlistRegistration> = {},
): WaitlistRegistration {
  const registeredAt = overrides.registeredAt ?? new Date("2026-12-15T10:00:00.000Z");
  const email = normalizeWaitlistEmail(
    overrides.email ?? `user-${randomUUID()}@example.com`,
  );
  return {
    id: overrides.id ?? randomUUID(),
    email,
    name: overrides.name ?? "Waitlist User",
    source: overrides.source ?? "WAITLIST_PAGE",
    status: overrides.status ?? "REGISTERED",
    eligibilityStatus: overrides.eligibilityStatus ?? "ELIGIBLE",
    registeredAt,
    promotionStartsAt:
      overrides.promotionStartsAt ?? new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
    promotionEndsAt:
      overrides.promotionEndsAt ?? new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
    confirmationEmailStatus: overrides.confirmationEmailStatus ?? "PENDING",
    confirmationEmailAttempts: overrides.confirmationEmailAttempts ?? 0,
    confirmationEmailLastAttemptAt: overrides.confirmationEmailLastAttemptAt ?? null,
    confirmationEmailSentAt: overrides.confirmationEmailSentAt ?? null,
    confirmationEmailNextAttemptAt: overrides.confirmationEmailNextAttemptAt ?? null,
    confirmationEmailErrorCode: overrides.confirmationEmailErrorCode ?? null,
    confirmationEmailErrorMessage: overrides.confirmationEmailErrorMessage ?? null,
    confirmationEmailProviderMessageId:
      overrides.confirmationEmailProviderMessageId ?? null,
    confirmationEmailClaimToken: overrides.confirmationEmailClaimToken ?? null,
    confirmationEmailFirstSubmittedAt:
      overrides.confirmationEmailFirstSubmittedAt ?? null,
    confirmationEmailPayloadFingerprint:
      overrides.confirmationEmailPayloadFingerprint ?? null,
    confirmationEmailAutoRolloutEligible:
      overrides.confirmationEmailAutoRolloutEligible ?? false,
    confirmationEmailDeliveryStatus:
      overrides.confirmationEmailDeliveryStatus ?? "UNKNOWN",
    confirmationEmailLastDeliveryEventAt:
      overrides.confirmationEmailLastDeliveryEventAt ?? null,
    confirmationEmailDeliveredAt: overrides.confirmationEmailDeliveredAt ?? null,
    createdAt: overrides.createdAt ?? registeredAt,
    updatedAt: overrides.updatedAt ?? registeredAt,
  };
}

function toListRecord(record: WaitlistRegistration): WaitlistAdminListRecord {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    registeredAt: record.registeredAt,
    status: record.status,
    eligibilityStatus: record.eligibilityStatus,
    confirmationEmailStatus: record.confirmationEmailStatus,
    confirmationEmailDeliveryStatus: record.confirmationEmailDeliveryStatus,
    confirmationEmailAttempts: record.confirmationEmailAttempts,
    confirmationEmailSentAt: record.confirmationEmailSentAt,
    confirmationEmailErrorCode: record.confirmationEmailErrorCode,
    confirmationEmailFirstSubmittedAt: record.confirmationEmailFirstSubmittedAt,
    confirmationEmailPayloadFingerprint: record.confirmationEmailPayloadFingerprint,
    confirmationEmailAutoRolloutEligible: record.confirmationEmailAutoRolloutEligible,
  };
}

function toDetailRecord(record: WaitlistRegistration): WaitlistAdminDetailRecord {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    source: record.source,
    registeredAt: record.registeredAt,
    status: record.status,
    eligibilityStatus: record.eligibilityStatus,
    promotionStartsAt: record.promotionStartsAt,
    promotionEndsAt: record.promotionEndsAt,
    confirmationEmailStatus: record.confirmationEmailStatus,
    confirmationEmailAttempts: record.confirmationEmailAttempts,
    confirmationEmailLastAttemptAt: record.confirmationEmailLastAttemptAt,
    confirmationEmailSentAt: record.confirmationEmailSentAt,
    confirmationEmailNextAttemptAt: record.confirmationEmailNextAttemptAt,
    confirmationEmailProviderMessageId: record.confirmationEmailProviderMessageId,
    confirmationEmailErrorCode: record.confirmationEmailErrorCode,
    confirmationEmailErrorMessage: record.confirmationEmailErrorMessage,
    confirmationEmailFirstSubmittedAt: record.confirmationEmailFirstSubmittedAt,
    confirmationEmailPayloadFingerprint: record.confirmationEmailPayloadFingerprint,
    confirmationEmailAutoRolloutEligible: record.confirmationEmailAutoRolloutEligible,
    confirmationEmailDeliveryStatus: record.confirmationEmailDeliveryStatus,
    confirmationEmailLastDeliveryEventAt: record.confirmationEmailLastDeliveryEventAt,
    confirmationEmailDeliveredAt: record.confirmationEmailDeliveredAt,
    updatedAt: record.updatedAt,
    confirmationReconciliationEvents: [],
    confirmationDeliveryEvents: [],
  };
}

export class InMemoryWaitlistAdminRepository implements IWaitlistAdminRepository {
  registrations: WaitlistRegistration[] = [];
  campaignLinkedRegistrationIds = new Set<string>();
  unmatchedDeliveryEvents: Array<{
    id: string;
    eventType: string;
    providerEmailId: string | null;
    occurredAt: Date;
    receivedAt: Date;
  }> = [];

  async listRegistrations(
    page: number,
    limit: number,
    filters: WaitlistRegistrationListFilters,
  ): Promise<{ items: WaitlistAdminListRecord[]; total: number }> {
    const search = filters.search?.toLowerCase();
    const filtered = this.registrations
      .filter((record) => {
        if (filters.status && record.status !== filters.status) return false;
        if (
          filters.eligibilityStatus &&
          record.eligibilityStatus !== filters.eligibilityStatus
        ) {
          return false;
        }
        if (
          filters.confirmationEmailStatus &&
          record.confirmationEmailStatus !== filters.confirmationEmailStatus
        ) {
          return false;
        }
        if (filters.from && record.registeredAt.getTime() < filters.from.getTime()) {
          return false;
        }
        if (filters.to && record.registeredAt.getTime() > filters.to.getTime()) {
          return false;
        }
        if (
          search &&
          !record.name.toLowerCase().includes(search) &&
          !record.email.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = b.registeredAt.getTime() - a.registeredAt.getTime();
        if (diff !== 0) return diff;
        return b.id.localeCompare(a.id);
      });

    return {
      items: filtered
        .slice((page - 1) * limit, (page - 1) * limit + limit)
        .map(toListRecord),
      total: filtered.length,
    };
  }

  async findRegistrationById(id: string): Promise<WaitlistAdminDetailRecord | null> {
    const record = this.registrations.find((item) => item.id === id);
    return record ? toDetailRecord(record) : null;
  }

  async retryFailedConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RetryWaitlistConfirmationEmailResult> {
    const record = this.registrations.find((item) => item.id === registrationId);
    if (!record) {
      return { outcome: "NOT_FOUND" };
    }
    if (record.confirmationEmailStatus !== "FAILED") {
      return {
        outcome: "NOT_FAILED",
        registration: {
          id: record.id,
          confirmationEmailStatus: record.confirmationEmailStatus,
          confirmationEmailAttempts: record.confirmationEmailAttempts,
          confirmationEmailNextAttemptAt: record.confirmationEmailNextAttemptAt,
          confirmationEmailErrorCode: record.confirmationEmailErrorCode,
        },
        requeuedCount: 0,
      };
    }
    if (
      isWaitlistConfirmationEmailAmbiguousErrorCode(record.confirmationEmailErrorCode)
    ) {
      return {
        outcome: "RECONCILIATION_REQUIRED",
        registration: {
          id: record.id,
          confirmationEmailStatus: record.confirmationEmailStatus,
          confirmationEmailAttempts: record.confirmationEmailAttempts,
          confirmationEmailNextAttemptAt: record.confirmationEmailNextAttemptAt,
          confirmationEmailErrorCode: record.confirmationEmailErrorCode,
        },
        requeuedCount: 0,
      };
    }
    record.confirmationEmailStatus = "PENDING";
    record.confirmationEmailAttempts = 0;
    record.confirmationEmailNextAttemptAt = now;
    record.confirmationEmailClaimToken = null;
    record.confirmationEmailProviderMessageId = null;
    record.confirmationEmailSentAt = null;
    record.confirmationEmailErrorCode = null;
    record.confirmationEmailErrorMessage = null;
    record.updatedAt = now;
    return {
      outcome: "RETRIED",
      registration: {
        id: record.id,
        confirmationEmailStatus: record.confirmationEmailStatus,
        confirmationEmailAttempts: record.confirmationEmailAttempts,
        confirmationEmailNextAttemptAt: record.confirmationEmailNextAttemptAt,
        confirmationEmailErrorCode: record.confirmationEmailErrorCode,
      },
      requeuedCount: 1,
    };
  }

  async recoverConfirmationEmail(
    registrationId: string,
    now: Date,
  ): Promise<RecoverWaitlistConfirmationEmailResult> {
    const record = this.registrations.find((item) => item.id === registrationId);
    if (!record) return { outcome: "NOT_FOUND" };
    const snapshot = () => ({
      id: record.id,
      confirmationEmailStatus: record.confirmationEmailStatus,
      confirmationEmailAttempts: record.confirmationEmailAttempts,
      confirmationEmailNextAttemptAt: record.confirmationEmailNextAttemptAt,
      confirmationEmailErrorCode: record.confirmationEmailErrorCode,
      confirmationEmailFirstSubmittedAt: record.confirmationEmailFirstSubmittedAt,
      confirmationEmailPayloadFingerprint: record.confirmationEmailPayloadFingerprint,
      confirmationEmailProviderMessageId: record.confirmationEmailProviderMessageId,
      confirmationEmailLastAttemptAt: record.confirmationEmailLastAttemptAt,
      confirmationEmailSentAt: record.confirmationEmailSentAt,
      confirmationEmailClaimToken: record.confirmationEmailClaimToken,
      updatedAt: record.updatedAt,
    });
    if (record.confirmationEmailStatus === "SENT") {
      return {
        outcome: "NOT_RECOVERABLE",
        reason: "ALREADY_SENT",
        registration: snapshot(),
      };
    }
    if (record.confirmationEmailStatus === "FAILED") {
      return {
        outcome: "NOT_RECOVERABLE",
        reason: "FAILED_REQUIRES_RETRY_OR_RECONCILIATION",
        registration: snapshot(),
      };
    }
    const hasFirst = record.confirmationEmailFirstSubmittedAt !== null;
    const hasFp = record.confirmationEmailPayloadFingerprint !== null;
    if (record.confirmationEmailStatus === "SENDING") {
      const last = record.confirmationEmailLastAttemptAt ?? record.updatedAt;
      if (
        now.getTime() - last.getTime() <
        WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS
      ) {
        return {
          outcome: "NOT_RECOVERABLE",
          reason: "IN_PROGRESS",
          registration: snapshot(),
        };
      }
      const preSubmissionSafe =
        !hasFirst &&
        !hasFp &&
        (record.confirmationEmailErrorCode === null ||
          record.confirmationEmailErrorCode ===
            WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE);
      if (preSubmissionSafe) {
        record.confirmationEmailStatus = "PENDING";
        record.confirmationEmailNextAttemptAt = now;
        record.confirmationEmailClaimToken = null;
        record.confirmationEmailErrorCode =
          WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE;
        record.confirmationEmailErrorMessage =
          buildWaitlistConfirmationEmailFailureMessage(
            WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
          );
        record.updatedAt = now;
        return {
          outcome: "RECOVERED",
          mode: "PRE_SUBMISSION",
          registration: snapshot(),
        };
      }
      record.confirmationEmailStatus = "FAILED";
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailClaimToken = null;
      record.confirmationEmailErrorCode =
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS;
      record.confirmationEmailErrorMessage =
        buildWaitlistConfirmationEmailFailureMessage(
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS,
        );
      record.updatedAt = now;
      return { outcome: "MARKED_AMBIGUOUS", registration: snapshot() };
    }
    if (
      now.getTime() - record.updatedAt.getTime() <
      WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS
    ) {
      return {
        outcome: "NOT_RECOVERABLE",
        reason: "IN_PROGRESS",
        registration: snapshot(),
      };
    }
    if (!hasFirst && !hasFp) {
      if (
        record.confirmationEmailAttempts === 0 ||
        record.confirmationEmailErrorCode ===
          WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE
      ) {
        record.confirmationEmailStatus = "PENDING";
        record.confirmationEmailNextAttemptAt = now;
        record.confirmationEmailClaimToken = null;
        record.confirmationEmailErrorCode =
          WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE;
        record.confirmationEmailErrorMessage =
          buildWaitlistConfirmationEmailFailureMessage(
            WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
          );
        record.updatedAt = now;
        return {
          outcome: "RECOVERED",
          mode: "PRE_SUBMISSION",
          registration: snapshot(),
        };
      }
      record.confirmationEmailStatus = "FAILED";
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailClaimToken = null;
      record.confirmationEmailErrorCode =
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED;
      record.confirmationEmailErrorMessage =
        buildWaitlistConfirmationEmailFailureMessage(
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
        );
      record.updatedAt = now;
      return { outcome: "MARKED_ACTION_REQUIRED", registration: snapshot() };
    }
    if (hasFirst !== hasFp) {
      record.confirmationEmailStatus = "FAILED";
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailClaimToken = null;
      record.confirmationEmailErrorCode =
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED;
      record.confirmationEmailErrorMessage =
        buildWaitlistConfirmationEmailFailureMessage(
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
        );
      record.updatedAt = now;
      return { outcome: "MARKED_ACTION_REQUIRED", registration: snapshot() };
    }
    if (
      isWaitlistConfirmationIdempotencyWindowExpired(
        record.confirmationEmailFirstSubmittedAt,
        now,
      )
    ) {
      record.confirmationEmailStatus = "FAILED";
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailClaimToken = null;
      record.confirmationEmailErrorCode =
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED;
      record.confirmationEmailErrorMessage =
        buildWaitlistConfirmationEmailFailureMessage(
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED,
        );
      record.updatedAt = now;
      return { outcome: "MARKED_ACTION_REQUIRED", registration: snapshot() };
    }
    record.confirmationEmailStatus = "PENDING";
    record.confirmationEmailNextAttemptAt = now;
    record.confirmationEmailClaimToken = null;
    record.confirmationEmailErrorCode = null;
    record.confirmationEmailErrorMessage = null;
    record.updatedAt = now;
    return {
      outcome: "RECOVERED",
      mode: "PRIOR_SUBMISSION_WITHIN_WINDOW",
      registration: snapshot(),
    };
  }

  async deleteRegistration(
    registrationId: string,
  ): Promise<DeleteWaitlistRegistrationResult> {
    const index = this.registrations.findIndex((item) => item.id === registrationId);
    if (index === -1) {
      return { outcome: "NOT_FOUND" };
    }
    if (this.campaignLinkedRegistrationIds.has(registrationId)) {
      return { outcome: "HAS_CAMPAIGN_RECIPIENTS" };
    }
    this.registrations.splice(index, 1);
    return { outcome: "DELETED" };
  }

  async resolveReconciliation(input: {
    registrationId: string;
    actorUserId: string;
    action: "CONFIRM_PROVIDER_ACCEPTED" | "CONFIRM_NOT_ACCEPTED" | "KEEP_BLOCKED";
    reason: string;
    providerMessageId?: string | null;
    now: Date;
  }) {
    const record = this.registrations.find((item) => item.id === input.registrationId);
    if (!record) return { outcome: "NOT_FOUND" as const };
    if (
      record.confirmationEmailStatus !== "FAILED" ||
      !isWaitlistConfirmationEmailAmbiguousErrorCode(record.confirmationEmailErrorCode)
    ) {
      return { outcome: "NOT_RECONCILIATION_REQUIRED" as const };
    }
    const providerMessageId =
      input.providerMessageId ?? record.confirmationEmailProviderMessageId ?? null;
    let resultingStatus = record.confirmationEmailStatus;
    let resultingErrorCode = record.confirmationEmailErrorCode;
    if (input.action === "CONFIRM_PROVIDER_ACCEPTED") {
      if (!providerMessageId) return { outcome: "EVIDENCE_REQUIRED" as const };
      resultingStatus = "SENT";
      resultingErrorCode = null;
      record.confirmationEmailStatus = "SENT";
      record.confirmationEmailProviderMessageId = providerMessageId;
      record.confirmationEmailSentAt = input.now;
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailErrorCode = null;
      record.confirmationEmailErrorMessage = null;
    } else if (input.action === "CONFIRM_NOT_ACCEPTED") {
      if (record.confirmationEmailProviderMessageId || input.providerMessageId) {
        return { outcome: "EVIDENCE_REQUIRED" as const };
      }
      resultingStatus = "FAILED";
      resultingErrorCode = "EMAIL_DELIVERY_NOT_ACCEPTED_CONFIRMED";
      record.confirmationEmailNextAttemptAt = null;
      record.confirmationEmailErrorCode = resultingErrorCode;
      record.confirmationEmailErrorMessage = "Confirmed not accepted.";
    }
    return {
      outcome: "RESOLVED" as const,
      event: {
        id: randomUUID(),
        registrationId: record.id,
        action: input.action,
        actorUserId: input.actorUserId,
        reason: input.reason,
        previousStatus: "FAILED" as const,
        previousErrorCode: null,
        providerMessageId,
        resultingStatus,
        resultingErrorCode,
        createdAt: input.now,
      },
      registration: {
        id: record.id,
        confirmationEmailStatus: record.confirmationEmailStatus,
        confirmationEmailErrorCode: record.confirmationEmailErrorCode,
        confirmationEmailProviderMessageId: record.confirmationEmailProviderMessageId,
      },
    };
  }

  async listUnmatchedDeliveryEvents(
    page: number,
    limit: number,
  ): Promise<{
    items: Array<{
      id: string;
      eventType: string;
      providerEmailId: string | null;
      occurredAt: Date;
      receivedAt: Date;
    }>;
    total: number;
  }> {
    const sorted = [...this.unmatchedDeliveryEvents].sort((a, b) => {
      const diff = a.receivedAt.getTime() - b.receivedAt.getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
    return {
      items: sorted.slice((page - 1) * limit, (page - 1) * limit + limit),
      total: sorted.length,
    };
  }

  async getStats(input: { cutoffAt: Date }): Promise<WaitlistAdminStatsRecord> {
    const stats: WaitlistAdminStatsRecord = {
      totalRegistrations: this.registrations.length,
      eligibleRegistrations: 0,
      ineligibleRegistrations: 0,
      afterCutoffRegistrations: 0,
      unsubscribedRegistrations: 0,
      confirmationEmailPending: 0,
      confirmationEmailSending: 0,
      confirmationEmailSent: 0,
      confirmationEmailFailed: 0,
    };
    for (const record of this.registrations) {
      if (record.eligibilityStatus === "ELIGIBLE") {
        stats.eligibleRegistrations += 1;
      } else {
        stats.ineligibleRegistrations += 1;
      }
      if (record.registeredAt.getTime() > input.cutoffAt.getTime()) {
        stats.afterCutoffRegistrations += 1;
      }
      if (record.status === "UNSUBSCRIBED") {
        stats.unsubscribedRegistrations += 1;
      }
      switch (record.confirmationEmailStatus) {
        case "PENDING":
          stats.confirmationEmailPending += 1;
          break;
        case "SENDING":
          stats.confirmationEmailSending += 1;
          break;
        case "SENT":
          stats.confirmationEmailSent += 1;
          break;
        case "FAILED":
          stats.confirmationEmailFailed += 1;
          break;
      }
    }
    return stats;
  }
}
