import { randomBytes } from "node:crypto";
import {
  Prisma,
  type WaitlistEligibilityStatus,
  type WaitlistRegistration,
} from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
  WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE,
  buildWaitlistConfirmationEmailFailureMessage,
} from "./waitlist.confirmation-email.failures.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
  isWaitlistConfirmationIdempotencyWindowExpired,
} from "./waitlist.confirmation-email.policy.js";
import {
  isValidWaitlistRecipientEmail,
  normalizeWaitlistEmail,
} from "./waitlist.policy.js";
import { reconcileUnmatchedWaitlistDeliveryEventsForRegistration } from "./waitlist.webhook.repository.js";

export {
  CONFIRMATION_EMAIL_STALE_CLAIM_ERROR_CODE,
  CONFIRMATION_EMAIL_STALE_CLAIM_ERROR_MESSAGE,
} from "./waitlist.confirmation-email.failures.js";

/** Generates an unpredictable 256-bit claim capability token per claim attempt. */
export function generateWaitlistConfirmationClaimToken(): string {
  return randomBytes(32).toString("hex");
}

export type CreateWaitlistRegistrationInput = {
  name: string;
  email: string;
  source: string;
  eligibilityStatus: "ELIGIBLE" | "INELIGIBLE";
  registeredAt: Date;
  promotionStartsAt: Date;
  promotionEndsAt: Date;
  /** Whether confirmation emails are currently enabled by admin operational controls. */
  confirmationEmailEnabled?: boolean;
};

export type CreateWaitlistRegistrationResult =
  { outcome: "CREATED"; registration: WaitlistRegistration } | { outcome: "DUPLICATE" };

export type WaitlistConfirmationEmailRecipient = {
  email: string;
  name: string;
  eligibilityStatus: WaitlistEligibilityStatus;
  promotionStartsAt: Date;
  promotionEndsAt: Date;
};

export type WaitlistConfirmationSubmissionBlockedReason =
  | "UNSUBSCRIBED"
  | "INELIGIBLE"
  | "AFTER_CUTOFF"
  | "INVALID_RECIPIENT"
  | "PAYLOAD_MISMATCH"
  | "IDEMPOTENCY_WINDOW_EXPIRED"
  | "LEGACY_REVIEW_REQUIRED";

export type PrepareWaitlistConfirmationEmailSubmissionResult =
  | {
      outcome: "READY";
      recipient: WaitlistConfirmationEmailRecipient;
      firstSubmittedAt: Date;
      payloadFingerprint: string;
    }
  | {
      outcome: "BLOCKED";
      reason: WaitlistConfirmationSubmissionBlockedReason;
    }
  | { outcome: "NOT_OWNED" };

export interface IWaitlistRegistrationRepository {
  createRegistration(
    input: CreateWaitlistRegistrationInput,
  ): Promise<CreateWaitlistRegistrationResult>;
  findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistration | null>;
  findRegistrationForDirectEmail(id: string): Promise<WaitlistRegistration | null>;
  claimDirectConfirmationEmail(input: {
    id: string;
    now: Date;
    claimToken: string;
  }): Promise<boolean>;
  prepareConfirmationEmailSubmission(input: {
    id: string;
    claimToken: string;
    now: Date;
    cutoffAt: Date;
    payloadFingerprint: string;
  }): Promise<PrepareWaitlistConfirmationEmailSubmissionResult>;
  markConfirmationEmailSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean>;
  markConfirmationEmailRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    errorCode: string;
    errorMessage: string;
  }): Promise<boolean>;
  markConfirmationEmailFailed(input: {
    id: string;
    claimToken: string;
    errorCode: string;
    errorMessage: string;
    providerMessageId?: string | null;
    sentAt?: Date | null;
  }): Promise<boolean>;
}

const EMAIL_UNIQUE_CONSTRAINT_TARGETS = new Set([
  "email",
  "WaitlistRegistration_email_key",
  "WaitlistRegistration_email_canonical_lower_trim_key",
]);

function isUniqueEmailConstraintError(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    (error as { code?: unknown }).code !== "P2002"
  ) {
    return false;
  }
  const meta = (error as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null || !("target" in meta)) {
    return false;
  }
  const target = (meta as { target?: unknown }).target;
  if (Array.isArray(target)) {
    return (
      target.length === 1 &&
      typeof target[0] === "string" &&
      EMAIL_UNIQUE_CONSTRAINT_TARGETS.has(target[0])
    );
  }
  return typeof target === "string" && EMAIL_UNIQUE_CONSTRAINT_TARGETS.has(target);
}

function claimOwnershipWhere(
  id: string,
  claimToken: string,
): Prisma.WaitlistRegistrationWhereInput {
  return {
    id,
    confirmationEmailStatus: "SENDING",
    confirmationEmailClaimToken: claimToken,
  };
}

function blockedReasonForRegistration(
  registration: Pick<
    WaitlistRegistration,
    "status" | "eligibilityStatus" | "registeredAt" | "email"
  >,
  cutoffAt: Date,
): "UNSUBSCRIBED" | "INELIGIBLE" | "AFTER_CUTOFF" | "INVALID_RECIPIENT" | null {
  if (registration.status !== "REGISTERED") return "UNSUBSCRIBED";
  if (registration.eligibilityStatus !== "ELIGIBLE") return "INELIGIBLE";
  if (registration.registeredAt.getTime() > cutoffAt.getTime()) return "AFTER_CUTOFF";
  if (!isValidWaitlistRecipientEmail(registration.email)) return "INVALID_RECIPIENT";
  return null;
}

function blockedFailureCode(
  reason: WaitlistConfirmationSubmissionBlockedReason,
): string {
  switch (reason) {
    case "UNSUBSCRIBED":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.UNSUBSCRIBED;
    case "INELIGIBLE":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INELIGIBLE;
    case "AFTER_CUTOFF":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AFTER_CUTOFF;
    case "INVALID_RECIPIENT":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INVALID_RECIPIENT;
    case "PAYLOAD_MISMATCH":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH;
    case "IDEMPOTENCY_WINDOW_EXPIRED":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED;
    case "LEGACY_REVIEW_REQUIRED":
      return WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED;
  }
}

function failedData(errorCode: string, errorMessage: string) {
  return {
    confirmationEmailStatus: "FAILED" as const,
    confirmationEmailNextAttemptAt: null,
    confirmationEmailClaimToken: null,
    confirmationEmailErrorCode: errorCode,
    confirmationEmailErrorMessage: errorMessage,
  };
}

export class PrismaWaitlistRegistrationRepository implements IWaitlistRegistrationRepository {
  async createRegistration(
    input: CreateWaitlistRegistrationInput,
  ): Promise<CreateWaitlistRegistrationResult> {
    try {
      const enabled = input.confirmationEmailEnabled !== false;
      const registration = await getPrismaClient().$transaction(async (tx) =>
        tx.waitlistRegistration.create({
          data: {
            name: input.name,
            email: normalizeWaitlistEmail(input.email),
            source: input.source,
            status: "REGISTERED",
            eligibilityStatus: input.eligibilityStatus,
            registeredAt: input.registeredAt,
            promotionStartsAt: input.promotionStartsAt,
            promotionEndsAt: input.promotionEndsAt,
            confirmationEmailStatus: enabled ? "PENDING" : "FAILED",
            confirmationEmailAttempts: 0,
            confirmationEmailNextAttemptAt: enabled ? input.registeredAt : null,
            confirmationEmailErrorCode: enabled
              ? null
              : WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED,
            confirmationEmailErrorMessage: enabled
              ? null
              : buildWaitlistConfirmationEmailFailureMessage(
                  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED,
                ),
          },
        }),
      );
      return { outcome: "CREATED", registration };
    } catch (error) {
      if (isUniqueEmailConstraintError(error)) {
        return { outcome: "DUPLICATE" };
      }
      throw error;
    }
  }

  async findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistration | null> {
    return getPrismaClient().waitlistRegistration.findUnique({
      where: { email: normalizeWaitlistEmail(normalizedEmail) },
    });
  }

  async findRegistrationForDirectEmail(
    id: string,
  ): Promise<WaitlistRegistration | null> {
    return getPrismaClient().waitlistRegistration.findUnique({
      where: { id },
    });
  }

  async claimDirectConfirmationEmail(input: {
    id: string;
    now: Date;
    claimToken: string;
  }): Promise<boolean> {
    const maxSafeSubmissionAt = new Date(
      input.now.getTime() - WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
    );
    const updated = await getPrismaClient().waitlistRegistration.updateMany({
      where: {
        id: input.id,
        confirmationEmailStatus: "PENDING",
        OR: [
          { confirmationEmailNextAttemptAt: null },
          { confirmationEmailNextAttemptAt: { lte: input.now } },
        ],
        AND: [
          {
            OR: [
              { confirmationEmailFirstSubmittedAt: null },
              { confirmationEmailFirstSubmittedAt: { gt: maxSafeSubmissionAt } },
            ],
          },
          {
            OR: [
              {
                AND: [
                  { confirmationEmailFirstSubmittedAt: { not: null } },
                  { confirmationEmailPayloadFingerprint: { not: null } },
                ],
              },
              {
                AND: [
                  { confirmationEmailAttempts: 0 },
                  { confirmationEmailFirstSubmittedAt: null },
                  { confirmationEmailPayloadFingerprint: null },
                ],
              },
              {
                AND: [
                  {
                    confirmationEmailErrorCode:
                      WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
                  },
                  { confirmationEmailFirstSubmittedAt: null },
                  { confirmationEmailPayloadFingerprint: null },
                ],
              },
            ],
          },
        ],
      },
      data: {
        confirmationEmailStatus: "SENDING",
        confirmationEmailAttempts: { increment: 1 },
        confirmationEmailLastAttemptAt: input.now,
        confirmationEmailNextAttemptAt: null,
        confirmationEmailClaimToken: input.claimToken,
        confirmationEmailErrorCode: WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE,
        confirmationEmailErrorMessage: null,
        updatedAt: input.now,
      },
    });
    return updated.count === 1;
  }

  async prepareConfirmationEmailSubmission(input: {
    id: string;
    claimToken: string;
    now: Date;
    cutoffAt: Date;
    payloadFingerprint: string;
  }): Promise<PrepareWaitlistConfirmationEmailSubmissionResult> {
    const prisma = getPrismaClient();
    const record = await prisma.waitlistRegistration.findFirst({
      where: claimOwnershipWhere(input.id, input.claimToken),
    });
    if (!record) return { outcome: "NOT_OWNED" };

    const markBlocked = async (reason: WaitlistConfirmationSubmissionBlockedReason) => {
      const errorCode = blockedFailureCode(reason);
      await prisma.waitlistRegistration.updateMany({
        where: claimOwnershipWhere(input.id, input.claimToken),
        data: failedData(
          errorCode,
          buildWaitlistConfirmationEmailFailureMessage(errorCode),
        ),
      });
    };

    const initialBlocked = blockedReasonForRegistration(record, input.cutoffAt);
    if (initialBlocked) {
      await markBlocked(initialBlocked);
      return { outcome: "BLOCKED", reason: initialBlocked };
    }

    const hasFirstSubmitted = record.confirmationEmailFirstSubmittedAt !== null;
    const hasFingerprint = record.confirmationEmailPayloadFingerprint !== null;
    if (hasFirstSubmitted !== hasFingerprint) {
      await markBlocked("LEGACY_REVIEW_REQUIRED");
      return { outcome: "BLOCKED", reason: "LEGACY_REVIEW_REQUIRED" };
    }
    if (
      record.confirmationEmailFirstSubmittedAt &&
      isWaitlistConfirmationIdempotencyWindowExpired(
        record.confirmationEmailFirstSubmittedAt,
        input.now,
      )
    ) {
      await markBlocked("IDEMPOTENCY_WINDOW_EXPIRED");
      return { outcome: "BLOCKED", reason: "IDEMPOTENCY_WINDOW_EXPIRED" };
    }
    if (
      record.confirmationEmailPayloadFingerprint &&
      record.confirmationEmailPayloadFingerprint !== input.payloadFingerprint
    ) {
      await markBlocked("PAYLOAD_MISMATCH");
      return { outcome: "BLOCKED", reason: "PAYLOAD_MISMATCH" };
    }
    if (!hasFirstSubmitted && !hasFingerprint) {
      // Only a freshly claimed job (or safe pre-submission stale claim) may
      // establish initial submission identity. Legacy unknown rows require review.
      if (
        record.confirmationEmailErrorCode !==
        WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE
      ) {
        await markBlocked("LEGACY_REVIEW_REQUIRED");
        return { outcome: "BLOCKED", reason: "LEGACY_REVIEW_REQUIRED" };
      }
    }

    const firstSubmittedAt = record.confirmationEmailFirstSubmittedAt ?? input.now;
    const payloadFingerprint =
      record.confirmationEmailPayloadFingerprint ?? input.payloadFingerprint;
    const prepared = await prisma.waitlistRegistration.updateMany({
      where: {
        ...claimOwnershipWhere(input.id, input.claimToken),
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        registeredAt: { lte: input.cutoffAt },
      },
      data: {
        confirmationEmailErrorCode:
          WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE,
        confirmationEmailErrorMessage: null,
        confirmationEmailFirstSubmittedAt: firstSubmittedAt,
        confirmationEmailPayloadFingerprint: payloadFingerprint,
      },
    });
    if (prepared.count === 1) {
      return {
        outcome: "READY",
        recipient: {
          email: record.email,
          name: record.name,
          eligibilityStatus: record.eligibilityStatus,
          promotionStartsAt: record.promotionStartsAt,
          promotionEndsAt: record.promotionEndsAt,
        },
        firstSubmittedAt,
        payloadFingerprint,
      };
    }

    const recheck = await prisma.waitlistRegistration.findFirst({
      where: claimOwnershipWhere(input.id, input.claimToken),
    });
    if (!recheck) return { outcome: "NOT_OWNED" };
    const blocked = blockedReasonForRegistration(recheck, input.cutoffAt);
    if (blocked) {
      await markBlocked(blocked);
      return { outcome: "BLOCKED", reason: blocked };
    }
    return { outcome: "NOT_OWNED" };
  }

  async markConfirmationEmailSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean> {
    const prisma = getPrismaClient();
    return prisma.$transaction(async (tx) => {
      const updated = await tx.waitlistRegistration.updateMany({
        where: claimOwnershipWhere(input.id, input.claimToken),
        data: {
          confirmationEmailStatus: "SENT",
          confirmationEmailSentAt: input.sentAt,
          confirmationEmailNextAttemptAt: null,
          confirmationEmailProviderMessageId: input.providerMessageId,
          confirmationEmailClaimToken: null,
          confirmationEmailErrorCode: null,
          confirmationEmailErrorMessage: null,
        },
      });
      if (updated.count !== 1) return false;
      if (input.providerMessageId) {
        await reconcileUnmatchedWaitlistDeliveryEventsForRegistration(
          tx,
          input.id,
          input.providerMessageId,
        );
      }
      return true;
    });
  }

  async markConfirmationEmailRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    errorCode: string;
    errorMessage: string;
  }): Promise<boolean> {
    const updated = await getPrismaClient().waitlistRegistration.updateMany({
      where: claimOwnershipWhere(input.id, input.claimToken),
      data: {
        confirmationEmailStatus: "PENDING",
        confirmationEmailNextAttemptAt: input.nextAttemptAt,
        confirmationEmailClaimToken: null,
        confirmationEmailErrorCode: input.errorCode,
        confirmationEmailErrorMessage: input.errorMessage,
      },
    });
    return updated.count === 1;
  }

  async markConfirmationEmailFailed(input: {
    id: string;
    claimToken: string;
    errorCode: string;
    errorMessage: string;
    providerMessageId?: string | null;
    sentAt?: Date | null;
  }): Promise<boolean> {
    const prisma = getPrismaClient();
    const updateData = {
      confirmationEmailStatus: "FAILED" as const,
      confirmationEmailNextAttemptAt: null,
      confirmationEmailClaimToken: null,
      confirmationEmailErrorCode: input.errorCode,
      confirmationEmailErrorMessage: input.errorMessage,
      ...(input.providerMessageId !== undefined
        ? { confirmationEmailProviderMessageId: input.providerMessageId }
        : {}),
      ...(input.sentAt !== undefined ? { confirmationEmailSentAt: input.sentAt } : {}),
    };
    if (!input.providerMessageId) {
      const updated = await prisma.waitlistRegistration.updateMany({
        where: claimOwnershipWhere(input.id, input.claimToken),
        data: updateData,
      });
      return updated.count === 1;
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.waitlistRegistration.updateMany({
        where: claimOwnershipWhere(input.id, input.claimToken),
        data: updateData,
      });
      if (updated.count !== 1) return false;
      await reconcileUnmatchedWaitlistDeliveryEventsForRegistration(
        tx,
        input.id,
        input.providerMessageId!,
      );
      return true;
    });
  }
}

export const waitlistRegistrationRepository =
  new PrismaWaitlistRegistrationRepository();
