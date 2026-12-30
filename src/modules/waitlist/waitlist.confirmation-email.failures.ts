import type { WaitlistEmailDeliveryStatus } from "@prisma/client";

/**
 * Internal marker stored in confirmationEmailErrorCode while a provider
 * submission is in flight. It allows lease recovery to distinguish a claimed
 * job that never reached the provider from one that may already have been
 * accepted, without a schema migration.
 */
export const WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE =
  "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS";

/** Marker stored while a job is claimed but has not reached provider preparation. */
export const WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE =
  "WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING";

/** Safe pre-submission crash recovery marker (provider was never called). */
export const WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE =
  "WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION";

export const WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES = {
  RETRYABLE: "EMAIL_DELIVERY_RETRYABLE",
  RATE_LIMITED: "EMAIL_DELIVERY_RATE_LIMITED",
  PERMANENT: "EMAIL_DELIVERY_PERMANENT",
  AMBIGUOUS: "EMAIL_DELIVERY_AMBIGUOUS",
  TIMEOUT_AMBIGUOUS: "EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS",
  ACCEPTED_PERSISTENCE_FAILED: "EMAIL_DELIVERY_ACCEPTED_PERSISTENCE_FAILED",
  CONCURRENT_AMBIGUOUS: "EMAIL_DELIVERY_CONCURRENT_IDEMPOTENT_AMBIGUOUS",
  INTERRUPTED_AMBIGUOUS: "EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS",
  PAYLOAD_MISMATCH: "EMAIL_DELIVERY_PAYLOAD_MISMATCH",
  IDEMPOTENCY_WINDOW_EXPIRED: "EMAIL_DELIVERY_IDEMPOTENCY_WINDOW_EXPIRED",
  LEGACY_REVIEW_REQUIRED: "EMAIL_DELIVERY_LEGACY_REVIEW_REQUIRED",
  NOT_ACCEPTED_CONFIRMED: "EMAIL_DELIVERY_NOT_ACCEPTED_CONFIRMED",
  INVALID_RECIPIENT: "WAITLIST_CONFIRMATION_EMAIL_INVALID_RECIPIENT",
  INELIGIBLE: "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_INELIGIBLE",
  UNSUBSCRIBED: "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_UNSUBSCRIBED",
  AFTER_CUTOFF: "WAITLIST_CONFIRMATION_EMAIL_REGISTRATION_AFTER_CUTOFF",
  STALE_CLAIM: "CONFIRMATION_EMAIL_STALE_CLAIM",
  ADMIN_DISABLED: "WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED",
} as const;

export const CONFIRMATION_EMAIL_STALE_CLAIM_ERROR_CODE =
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.STALE_CLAIM;
export const CONFIRMATION_EMAIL_STALE_CLAIM_ERROR_MESSAGE =
  "Confirmation email delivery claim expired.";

export type WaitlistConfirmationEmailFailureClassification =
  "RETRYABLE" | "PERMANENT" | "AMBIGUOUS" | "ELIGIBILITY";

export type WaitlistConfirmationEmailDisplayState =
  | "PENDING"
  | "PROCESSING"
  | "SENDING"
  | "RETRYING"
  | "SENT"
  | "FAILED"
  | "ACTION_REQUIRED"
  | "RECONCILIATION_REQUIRED";

export function buildWaitlistConfirmationEmailFailureMessage(
  errorCode: string,
  options: { terminal?: boolean; direct?: boolean } = {},
): string {
  switch (errorCode) {
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RETRYABLE:
      if (options.direct) {
        return "Temporary email delivery failure during direct delivery; no automatic retry was scheduled.";
      }
      return options.terminal
        ? "Temporary email delivery failure reached the maximum attempt limit."
        : "Temporary email delivery failure; retry is scheduled.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RATE_LIMITED:
      if (options.direct) {
        return "Email provider rate limit reached during direct delivery; no automatic retry was scheduled.";
      }
      return options.terminal
        ? "Email provider rate limit persisted through the maximum attempt limit."
        : "Email provider rate limit reached; retry is scheduled no earlier than allowed.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PERMANENT:
      return "Email delivery failed permanently; no automatic retry will be attempted.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS:
      return "Email delivery outcome is ambiguous; manual reconciliation is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.TIMEOUT_AMBIGUOUS:
      return "Email provider request timed out; delivery outcome is ambiguous and manual reconciliation is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED:
      return "Email provider accepted the message, but the delivery status could not be persisted; manual reconciliation is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS:
      return "Confirmation email delivery was interrupted after submission began; the provider outcome is ambiguous and manual reconciliation is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.CONCURRENT_AMBIGUOUS:
      return "Email provider reported a concurrent request with the same idempotency key; manual reconciliation is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH:
      return "Confirmation email payload differs from the original submission; automatic and ordinary retry are blocked pending owner review.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED:
      return "The safe provider idempotency retry window has expired; automatic and ordinary retry are blocked pending owner review.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED:
      return "This legacy job lacks reliable submission identity metadata; owner review is required before any resend.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.NOT_ACCEPTED_CONFIRMED:
      return "Reconciliation confirmed the provider did not accept the original submission; any retry is subject to the safe retry window and manual authorization.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INVALID_RECIPIENT:
      return "Recipient email address is invalid; confirmation email was not sent.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INELIGIBLE:
      return "Registration is not eligible for a confirmation email; no email was sent.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.UNSUBSCRIBED:
      return "Registration is unsubscribed; confirmation email was not sent.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AFTER_CUTOFF:
      return "Registration is after the waitlist cutoff; confirmation email was not sent.";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.STALE_CLAIM:
      return CONFIRMATION_EMAIL_STALE_CLAIM_ERROR_MESSAGE;
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED:
      return "Confirmation emails are currently disabled by an administrator.";
    case WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING_CODE:
      return "Confirmation email claim is awaiting provider preparation.";
    case WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE:
      return "A pre-submission claim expired before any provider call; safe to retry.";
    default:
      return "Confirmation email delivery failed.";
  }
}

export const WAITLIST_CONFIRMATION_EMAIL_AMBIGUOUS_ERROR_CODES = [
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.TIMEOUT_AMBIGUOUS,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.CONCURRENT_AMBIGUOUS,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS,
] as const;

export const WAITLIST_CONFIRMATION_EMAIL_ACTION_REQUIRED_ERROR_CODES = [
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
] as const;

export const WAITLIST_CONFIRMATION_EMAIL_ELIGIBILITY_BLOCK_ERROR_CODES = [
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INVALID_RECIPIENT,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INELIGIBLE,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.UNSUBSCRIBED,
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AFTER_CUTOFF,
] as const;

/** Ordinary manual retry must reject all of these codes without mutation. */
export const WAITLIST_CONFIRMATION_EMAIL_RETRY_BLOCKED_ERROR_CODES = [
  ...WAITLIST_CONFIRMATION_EMAIL_AMBIGUOUS_ERROR_CODES,
  ...WAITLIST_CONFIRMATION_EMAIL_ACTION_REQUIRED_ERROR_CODES,
  ...WAITLIST_CONFIRMATION_EMAIL_ELIGIBILITY_BLOCK_ERROR_CODES,
] as const;

const AMBIGUOUS_ERROR_CODES = new Set<string>(
  WAITLIST_CONFIRMATION_EMAIL_AMBIGUOUS_ERROR_CODES,
);
const ACTION_REQUIRED_ERROR_CODES = new Set<string>(
  WAITLIST_CONFIRMATION_EMAIL_ACTION_REQUIRED_ERROR_CODES,
);
const RETRY_BLOCKED_ERROR_CODES = new Set<string>(
  WAITLIST_CONFIRMATION_EMAIL_RETRY_BLOCKED_ERROR_CODES,
);

export function isWaitlistConfirmationEmailActionRequiredErrorCode(
  errorCode: string | null | undefined,
): boolean {
  return Boolean(errorCode && ACTION_REQUIRED_ERROR_CODES.has(errorCode));
}

export function isWaitlistConfirmationEmailRetryBlockedErrorCode(
  errorCode: string | null | undefined,
): boolean {
  return Boolean(errorCode && RETRY_BLOCKED_ERROR_CODES.has(errorCode));
}

export function isWaitlistConfirmationEmailAmbiguousErrorCode(
  errorCode: string | null | undefined,
): boolean {
  return Boolean(errorCode && AMBIGUOUS_ERROR_CODES.has(errorCode));
}

export function classifyWaitlistConfirmationEmailFailure(
  errorCode: string | null | undefined,
): WaitlistConfirmationEmailFailureClassification | null {
  if (!errorCode) return null;
  switch (errorCode) {
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RETRYABLE:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RATE_LIMITED:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.STALE_CLAIM:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ADMIN_DISABLED:
    case "EMAIL_DELIVERY_FAILED":
      return "RETRYABLE";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PERMANENT:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INVALID_RECIPIENT:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.NOT_ACCEPTED_CONFIRMED:
      return "PERMANENT";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INELIGIBLE:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.UNSUBSCRIBED:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AFTER_CUTOFF:
      return "ELIGIBILITY";
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.TIMEOUT_AMBIGUOUS:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.CONCURRENT_AMBIGUOUS:
    case WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS:
      return "AMBIGUOUS";
    default:
      return null;
  }
}

export function isWaitlistConfirmationEmailReconciliationRequired(
  errorCode: string | null | undefined,
): boolean {
  return isWaitlistConfirmationEmailAmbiguousErrorCode(errorCode);
}

export function deriveWaitlistConfirmationEmailDisplayState(input: {
  confirmationEmailStatus: WaitlistEmailDeliveryStatus;
  confirmationEmailAttempts: number;
  confirmationEmailErrorCode: string | null;
}): WaitlistConfirmationEmailDisplayState {
  const {
    confirmationEmailStatus,
    confirmationEmailAttempts,
    confirmationEmailErrorCode,
  } = input;
  if (confirmationEmailStatus === "SENT") return "SENT";
  if (confirmationEmailStatus === "FAILED") {
    if (isWaitlistConfirmationEmailAmbiguousErrorCode(confirmationEmailErrorCode)) {
      return "RECONCILIATION_REQUIRED";
    }
    if (
      isWaitlistConfirmationEmailActionRequiredErrorCode(confirmationEmailErrorCode)
    ) {
      return "ACTION_REQUIRED";
    }
    return "FAILED";
  }
  if (confirmationEmailStatus === "SENDING") {
    return confirmationEmailErrorCode ===
      WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS_CODE
      ? "SENDING"
      : "PROCESSING";
  }
  if (confirmationEmailAttempts > 0 || confirmationEmailErrorCode !== null) {
    return "RETRYING";
  }
  return "PENDING";
}
