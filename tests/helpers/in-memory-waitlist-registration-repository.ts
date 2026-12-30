import { randomUUID } from "node:crypto";
import type { WaitlistRegistration } from "@prisma/client";
import {
  WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
  WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE,
  buildWaitlistConfirmationEmailFailureMessage,
} from "../../src/modules/waitlist/waitlist.confirmation-email.failures.js";
import { WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS } from "../../src/modules/waitlist/waitlist.confirmation-email.policy.js";
import type {
  CreateWaitlistRegistrationInput,
  CreateWaitlistRegistrationResult,
  IWaitlistRegistrationRepository,
  PrepareWaitlistConfirmationEmailSubmissionResult,
} from "../../src/modules/waitlist/waitlist.registration.repository.js";
import {
  isValidWaitlistRecipientEmail,
  normalizeWaitlistEmail,
} from "../../src/modules/waitlist/waitlist.policy.js";

export class InMemoryWaitlistRegistrationRepository implements IWaitlistRegistrationRepository {
  registrations = new Map<string, WaitlistRegistration>();

  async createRegistration(
    input: CreateWaitlistRegistrationInput,
  ): Promise<CreateWaitlistRegistrationResult> {
    const email = normalizeWaitlistEmail(input.email);
    if (this.registrations.has(email)) {
      return { outcome: "DUPLICATE" };
    }
    const enabled = input.confirmationEmailEnabled !== false;
    const registration: WaitlistRegistration = {
      id: randomUUID(),
      email,
      name: input.name,
      source: input.source,
      status: "REGISTERED",
      eligibilityStatus: input.eligibilityStatus,
      registeredAt: input.registeredAt,
      promotionStartsAt: input.promotionStartsAt,
      promotionEndsAt: input.promotionEndsAt,
      confirmationEmailStatus: enabled ? "PENDING" : "FAILED",
      confirmationEmailAttempts: 0,
      confirmationEmailLastAttemptAt: null,
      confirmationEmailSentAt: null,
      confirmationEmailNextAttemptAt: enabled ? input.registeredAt : null,
      confirmationEmailErrorCode: enabled
        ? null
        : WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED,
      confirmationEmailErrorMessage: enabled
        ? null
        : buildWaitlistConfirmationEmailFailureMessage(
            WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED,
          ),
      confirmationEmailProviderMessageId: null,
      confirmationEmailClaimToken: null,
      confirmationEmailFirstSubmittedAt: null,
      confirmationEmailPayloadFingerprint: null,
      confirmationEmailAutoRolloutEligible: false,
      confirmationEmailDeliveryStatus: "UNKNOWN",
      confirmationEmailLastDeliveryEventAt: null,
      confirmationEmailDeliveredAt: null,
      createdAt: input.registeredAt,
      updatedAt: input.registeredAt,
    };
    this.registrations.set(email, registration);
    return { outcome: "CREATED", registration };
  }

  async findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistration | null> {
    return this.registrations.get(normalizeWaitlistEmail(normalizedEmail)) ?? null;
  }

  async findRegistrationForDirectEmail(
    id: string,
  ): Promise<WaitlistRegistration | null> {
    return this.findById(id);
  }

  async claimDirectConfirmationEmail(input: {
    id: string;
    now: Date;
    claimToken: string;
  }): Promise<boolean> {
    const record = this.findById(input.id);
    if (!record) return false;
    if (record.confirmationEmailStatus !== "PENDING") {
      return false;
    }
    if (
      record.confirmationEmailNextAttemptAt !== null &&
      record.confirmationEmailNextAttemptAt.getTime() > input.now.getTime()
    ) {
      return false;
    }
    const first = record.confirmationEmailFirstSubmittedAt ?? null;
    const fp = record.confirmationEmailPayloadFingerprint ?? null;
    const maxSafeSubmissionAt = new Date(
      input.now.getTime() - WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
    );
    if (first && first.getTime() <= maxSafeSubmissionAt.getTime()) return false;
    const hasSubmissionIdentity = first !== null && fp !== null;
    const freshPreSubmission =
      record.confirmationEmailAttempts === 0 && first === null && fp === null;
    const stalePreSubmission =
      record.confirmationEmailErrorCode ===
        WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE &&
      first === null &&
      fp === null;
    if (!hasSubmissionIdentity && !freshPreSubmission && !stalePreSubmission) {
      return false;
    }
    record.confirmationEmailStatus = "SENDING";
    record.confirmationEmailAttempts += 1;
    record.confirmationEmailLastAttemptAt = input.now;
    record.confirmationEmailNextAttemptAt = null;
    record.confirmationEmailClaimToken = input.claimToken;
    record.confirmationEmailErrorCode = WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE;
    record.confirmationEmailErrorMessage = null;
    record.updatedAt = input.now;
    return true;
  }

  async prepareConfirmationEmailSubmission(input: {
    id: string;
    claimToken: string;
    now: Date;
    cutoffAt: Date;
    payloadFingerprint: string;
  }): Promise<PrepareWaitlistConfirmationEmailSubmissionResult> {
    void input.now;
    const record = this.findById(input.id);
    if (!record || !this.isOwnedClaim(record, input.claimToken)) {
      return { outcome: "NOT_OWNED" };
    }
    const blockedReason = this.blockedReason(record, input.cutoffAt);
    if (blockedReason) {
      this.markBlocked(record, blockedReason);
      return { outcome: "BLOCKED", reason: blockedReason };
    }
    const first = record.confirmationEmailFirstSubmittedAt ?? null;
    const fp = record.confirmationEmailPayloadFingerprint ?? null;
    if ((first === null) !== (fp === null)) {
      this.markFailure(
        record,
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
      );
      return { outcome: "BLOCKED", reason: "LEGACY_REVIEW_REQUIRED" };
    }
    if (
      first &&
      input.now.getTime() - first.getTime() >=
        WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS
    ) {
      this.markFailure(
        record,
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED,
      );
      return { outcome: "BLOCKED", reason: "IDEMPOTENCY_WINDOW_EXPIRED" };
    }
    if (fp && fp !== input.payloadFingerprint) {
      this.markFailure(
        record,
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH,
      );
      return { outcome: "BLOCKED", reason: "PAYLOAD_MISMATCH" };
    }
    if (
      !first &&
      !fp &&
      record.confirmationEmailErrorCode !==
        WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE
    ) {
      this.markFailure(
        record,
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
      );
      return { outcome: "BLOCKED", reason: "LEGACY_REVIEW_REQUIRED" };
    }
    record.confirmationEmailFirstSubmittedAt = first ?? input.now;
    record.confirmationEmailPayloadFingerprint = fp ?? input.payloadFingerprint;
    record.confirmationEmailErrorCode =
      WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE;
    record.confirmationEmailErrorMessage = null;
    return {
      outcome: "READY",
      recipient: {
        email: record.email,
        name: record.name,
        eligibilityStatus: record.eligibilityStatus,
        promotionStartsAt: record.promotionStartsAt,
        promotionEndsAt: record.promotionEndsAt,
      },
      firstSubmittedAt: record.confirmationEmailFirstSubmittedAt,
      payloadFingerprint: record.confirmationEmailPayloadFingerprint,
    };
  }

  private markFailure(record: WaitlistRegistration, errorCode: string) {
    this.markFailed(record, {
      errorCode,
      errorMessage: buildWaitlistConfirmationEmailFailureMessage(errorCode),
    });
  }

  async markConfirmationEmailSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean> {
    const record = this.findById(input.id);
    if (!record || !this.isOwnedClaim(record, input.claimToken)) {
      return false;
    }
    record.confirmationEmailStatus = "SENT";
    record.confirmationEmailSentAt = input.sentAt;
    record.confirmationEmailNextAttemptAt = null;
    record.confirmationEmailProviderMessageId = input.providerMessageId;
    record.confirmationEmailClaimToken = null;
    record.confirmationEmailErrorCode = null;
    record.confirmationEmailErrorMessage = null;
    record.updatedAt = input.sentAt;
    return true;
  }

  async markConfirmationEmailRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    errorCode: string;
    errorMessage: string;
  }): Promise<boolean> {
    const record = this.findById(input.id);
    if (!record || !this.isOwnedClaim(record, input.claimToken)) {
      return false;
    }
    record.confirmationEmailStatus = "PENDING";
    record.confirmationEmailNextAttemptAt = input.nextAttemptAt;
    record.confirmationEmailClaimToken = null;
    record.confirmationEmailErrorCode = input.errorCode;
    record.confirmationEmailErrorMessage = input.errorMessage;
    record.updatedAt = new Date();
    return true;
  }

  async markConfirmationEmailFailed(input: {
    id: string;
    claimToken: string;
    errorCode: string;
    errorMessage: string;
    providerMessageId?: string | null;
    sentAt?: Date | null;
  }): Promise<boolean> {
    const record = this.findById(input.id);
    if (!record || !this.isOwnedClaim(record, input.claimToken)) {
      return false;
    }
    this.markFailed(record, input);
    return true;
  }

  private markFailed(
    record: WaitlistRegistration,
    input: {
      errorCode: string;
      errorMessage: string;
      providerMessageId?: string | null;
      sentAt?: Date | null;
    },
  ) {
    record.confirmationEmailStatus = "FAILED";
    record.confirmationEmailNextAttemptAt = null;
    record.confirmationEmailClaimToken = null;
    record.confirmationEmailErrorCode = input.errorCode;
    record.confirmationEmailErrorMessage = input.errorMessage;
    if (input.providerMessageId !== undefined) {
      record.confirmationEmailProviderMessageId = input.providerMessageId;
    }
    if (input.sentAt !== undefined) {
      record.confirmationEmailSentAt = input.sentAt;
    }
    record.updatedAt = new Date();
  }

  private markBlocked(
    record: WaitlistRegistration,
    reason: "UNSUBSCRIBED" | "INELIGIBLE" | "AFTER_CUTOFF" | "INVALID_RECIPIENT",
  ) {
    const code =
      reason === "UNSUBSCRIBED"
        ? WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.UNSUBSCRIBED
        : reason === "INELIGIBLE"
          ? WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INELIGIBLE
          : reason === "AFTER_CUTOFF"
            ? WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AFTER_CUTOFF
            : WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INVALID_RECIPIENT;
    this.markFailed(record, {
      errorCode: code,
      errorMessage: buildWaitlistConfirmationEmailFailureMessage(code),
    });
  }

  private blockedReason(
    record: WaitlistRegistration,
    cutoffAt: Date,
  ): "UNSUBSCRIBED" | "INELIGIBLE" | "AFTER_CUTOFF" | "INVALID_RECIPIENT" | null {
    if (record.status !== "REGISTERED") return "UNSUBSCRIBED";
    if (record.eligibilityStatus !== "ELIGIBLE") return "INELIGIBLE";
    if (record.registeredAt.getTime() > cutoffAt.getTime()) return "AFTER_CUTOFF";
    if (!isValidWaitlistRecipientEmail(record.email)) return "INVALID_RECIPIENT";
    return null;
  }

  private findById(id: string): WaitlistRegistration | null {
    for (const record of this.registrations.values()) {
      if (record.id === id) {
        return record;
      }
    }
    return null;
  }

  private isOwnedClaim(record: WaitlistRegistration, claimToken: string): boolean {
    return (
      record.confirmationEmailStatus === "SENDING" &&
      record.confirmationEmailClaimToken !== null &&
      record.confirmationEmailClaimToken === claimToken
    );
  }
}
