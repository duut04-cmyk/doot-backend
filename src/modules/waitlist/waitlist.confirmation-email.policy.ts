import { createHash } from "node:crypto";

/** Provider idempotency keys are retained for 24 hours. */
export const WAITLIST_CONFIRMATION_EMAIL_IDEMPOTENCY_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Conservative one-hour margin before the provider expiry boundary. */
export const WAITLIST_CONFIRMATION_EMAIL_IDEMPOTENCY_SAFETY_MARGIN_MS = 60 * 60 * 1000;
/** Maximum elapsed time from first submission for any automatic/manual retry. */
export const WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS =
  WAITLIST_CONFIRMATION_EMAIL_IDEMPOTENCY_WINDOW_MS -
  WAITLIST_CONFIRMATION_EMAIL_IDEMPOTENCY_SAFETY_MARGIN_MS;
/** Visibility window before the safe retry deadline (last hour). */
export const WAITLIST_CONFIRMATION_EMAIL_APPROACHING_DEADLINE_MS = 60 * 60 * 1000;
export const WAITLIST_CONFIRMATION_EMAIL_PAYLOAD_FINGERPRINT_VERSION = "v1";
/** Minimum age before an interrupted/stuck direct confirmation attempt is recoverable. */
export const WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS = 5 * 60 * 1000;

export function maxSafeConfirmationRetryAt(firstSubmittedAt: Date): Date {
  return new Date(
    firstSubmittedAt.getTime() + WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
  );
}

export function hasSafeWaitlistConfirmationRetryWindow(
  firstSubmittedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!firstSubmittedAt) return false;
  return now.getTime() < maxSafeConfirmationRetryAt(firstSubmittedAt).getTime();
}

export function isWaitlistConfirmationIdempotencyWindowExpired(
  firstSubmittedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!firstSubmittedAt) return false;
  return now.getTime() >= maxSafeConfirmationRetryAt(firstSubmittedAt).getTime();
}

export function isWaitlistConfirmationApproachingDeadline(
  firstSubmittedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!firstSubmittedAt) return false;
  const age = now.getTime() - firstSubmittedAt.getTime();
  return (
    age >=
      WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS -
        WAITLIST_CONFIRMATION_EMAIL_APPROACHING_DEADLINE_MS &&
    age < WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS
  );
}

export type WaitlistConfirmationEmailPayload = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type WaitlistConfirmationEmailPayloadInput = {
  registrationId: string;
  to: string;
  recipientName: string;
  eligibilityStatus?: string | null;
  promotionStartsAt?: Date | string | null;
  promotionEndsAt?: Date | string | null;
};

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : "invalid-date";
  }
  return value;
}

/**
 * Hash of the complete rendered provider payload. Any recipient, sender,
 * subject, policy copy, HTML/text or template change produces a new value.
 */
export function computeWaitlistConfirmationPayloadFingerprint(
  payload: WaitlistConfirmationEmailPayload,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        WAITLIST_CONFIRMATION_EMAIL_PAYLOAD_FINGERPRINT_VERSION,
        payload.from,
        payload.to,
        payload.subject,
        payload.html,
        payload.text,
      ]),
    )
    .digest("hex");
}

/**
 * Deterministic input fingerprint fallback for isolated unit tests using fake
 * senders that do not implement rendered-payload fingerprinting. Production
 * EmailService fingerprints the rendered payload directly.
 */
export function buildWaitlistConfirmationFallbackFingerprint(
  input: WaitlistConfirmationEmailPayloadInput,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        WAITLIST_CONFIRMATION_EMAIL_PAYLOAD_FINGERPRINT_VERSION,
        input.registrationId,
        input.to,
        input.recipientName,
        input.eligibilityStatus ?? null,
        isoOrNull(input.promotionStartsAt),
        isoOrNull(input.promotionEndsAt),
      ]),
    )
    .digest("hex");
}

export type WaitlistConfirmationLegacyClassification =
  | "SAFE_TO_PROCESS"
  | "SAFE_TO_RETRY_WITHIN_WINDOW"
  | "REQUIRES_RECONCILIATION"
  | "PERMANENTLY_BLOCKED"
  | "REQUIRES_OWNER_REVIEW";

export type WaitlistConfirmationClassificationInput = {
  now: Date;
  cutoffAt: Date;
  registrationStatus: "REGISTERED" | "UNSUBSCRIBED";
  eligibilityStatus: "ELIGIBLE" | "INELIGIBLE";
  registeredAt: Date;
  recipientValid: boolean;
  confirmationEmailStatus: "PENDING" | "SENDING" | "SENT" | "FAILED";
  confirmationEmailAttempts: number;
  confirmationEmailFirstSubmittedAt: Date | null;
  confirmationEmailPayloadFingerprint: string | null;
  confirmationEmailErrorCode: string | null;
};

const RECONCILIATION_CODES = new Set([
  "EMAIL_DELIVERY_AMBIGUOUS",
  "EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS",
  "EMAIL_DELIVERY_ACCEPTED_PERSISTENCE_FAILED",
  "EMAIL_DELIVERY_CONCURRENT_IDEMPOTENT_AMBIGUOUS",
  "EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS",
]);
const PERMANENT_BLOCK_CODES = new Set([
  "EMAIL_DELIVERY_PERMANENT",
  "WAITLIST_CONFIRMATION_EMAIL_INVALID_RECIPIENT",
  "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_INELIGIBLE",
  "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_UNSUBSCRIBED",
  "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_AFTER_CUTOFF",
]);
const OWNER_REVIEW_CODES = new Set([
  "EMAIL_DELIVERY_IDEMPOTENCY_WINDOW_EXPIRED",
  "EMAIL_DELIVERY_PAYLOAD_MISMATCH",
  "EMAIL_DELIVERY_LEGACY_REVIEW_REQUIRED",
]);

/**
 * Conservative classification used for legacy audit and readiness guidance.
 * Missing first-submission metadata or fingerprint is never treated as proof
 * that an earlier submission did not occur.
 */
export function classifyWaitlistConfirmationJob(
  input: WaitlistConfirmationClassificationInput,
): WaitlistConfirmationLegacyClassification {
  if (input.confirmationEmailStatus === "SENT") {
    return "PERMANENTLY_BLOCKED";
  }
  if (
    input.registrationStatus !== "REGISTERED" ||
    input.eligibilityStatus !== "ELIGIBLE" ||
    input.registeredAt.getTime() > input.cutoffAt.getTime() ||
    !input.recipientValid
  ) {
    return "PERMANENTLY_BLOCKED";
  }
  const code = input.confirmationEmailErrorCode;
  if (code && PERMANENT_BLOCK_CODES.has(code)) return "PERMANENTLY_BLOCKED";
  if (code && RECONCILIATION_CODES.has(code)) return "REQUIRES_RECONCILIATION";
  if (code && OWNER_REVIEW_CODES.has(code)) return "REQUIRES_OWNER_REVIEW";

  if (input.confirmationEmailStatus === "SENDING") {
    if (
      code === "WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING" &&
      input.confirmationEmailFirstSubmittedAt === null &&
      input.confirmationEmailPayloadFingerprint === null
    ) {
      return "SAFE_TO_PROCESS";
    }
    if (
      code === "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS" ||
      input.confirmationEmailFirstSubmittedAt !== null ||
      input.confirmationEmailPayloadFingerprint !== null ||
      code === null
    ) {
      return "REQUIRES_RECONCILIATION";
    }
    return "REQUIRES_RECONCILIATION";
  }

  const hasSubmissionIdentity =
    input.confirmationEmailFirstSubmittedAt !== null &&
    input.confirmationEmailPayloadFingerprint !== null;
  if (input.confirmationEmailStatus === "PENDING") {
    if (input.confirmationEmailFirstSubmittedAt === null) {
      if (
        input.confirmationEmailAttempts === 0 &&
        input.confirmationEmailErrorCode === null
      ) {
        return "SAFE_TO_PROCESS";
      }
      if (
        code === "WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION" &&
        input.confirmationEmailPayloadFingerprint === null
      ) {
        return "SAFE_TO_PROCESS";
      }
      return "REQUIRES_OWNER_REVIEW";
    }
    if (!hasSubmissionIdentity) return "REQUIRES_OWNER_REVIEW";
    if (
      isWaitlistConfirmationIdempotencyWindowExpired(
        input.confirmationEmailFirstSubmittedAt,
        input.now,
      )
    ) {
      return "REQUIRES_OWNER_REVIEW";
    }
    return "SAFE_TO_RETRY_WITHIN_WINDOW";
  }

  // FAILED, non-ambiguous codes remaining here are retryable/permanent
  // provider outcomes or explicit not-accepted resolution.
  if (!hasSubmissionIdentity) return "REQUIRES_OWNER_REVIEW";
  if (
    isWaitlistConfirmationIdempotencyWindowExpired(
      input.confirmationEmailFirstSubmittedAt,
      input.now,
    )
  ) {
    return "REQUIRES_OWNER_REVIEW";
  }
  return "SAFE_TO_RETRY_WITHIN_WINDOW";
}
