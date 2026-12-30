import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";

export type EmailDeliveryFailureClassification =
  "RETRYABLE" | "PERMANENT" | "AMBIGUOUS";

export type EmailDeliveryFailureReason =
  | "RETRYABLE"
  | "RATE_LIMITED"
  | "PERMANENT"
  | "AMBIGUOUS"
  | "TIMEOUT"
  | "CONCURRENT_IDEMPOTENT"
  | "IDEMPOTENCY_PAYLOAD_MISMATCH";

type EmailDeliveryErrorOptions = {
  message: string;
  classification: EmailDeliveryFailureClassification;
  reason: EmailDeliveryFailureReason;
  retryAfterMs?: number | null;
  providerStatus?: number | null;
  providerErrorName?: string | null;
  cause?: unknown;
};

/**
 * Safe provider delivery failure carrying only non-sensitive classification
 * metadata. Raw provider response bodies are never attached or persisted.
 */
export class EmailDeliveryError extends AppError {
  readonly classification: EmailDeliveryFailureClassification;
  readonly reason: EmailDeliveryFailureReason;
  readonly retryAfterMs: number | null;
  readonly providerStatus: number | null;
  readonly providerErrorName: string | null;

  constructor(options: EmailDeliveryErrorOptions) {
    super(options.message, {
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      ...(options.cause !== undefined ? { cause: options.cause } : {}),
    });
    this.name = "EmailDeliveryError";
    this.classification = options.classification;
    this.reason = options.reason;
    this.retryAfterMs = options.retryAfterMs ?? null;
    this.providerStatus = options.providerStatus ?? null;
    this.providerErrorName = options.providerErrorName ?? null;
  }
}

const SAFE_PROVIDER_ERROR_NAME_PATTERN = /^[a-z0-9_.:-]{1,64}$/i;

function safeProviderErrorName(name: unknown): string | null {
  return typeof name === "string" && SAFE_PROVIDER_ERROR_NAME_PATTERN.test(name)
    ? name
    : null;
}

/**
 * Parses an HTTP Retry-After value (delta seconds or HTTP-date) into a
 * non-negative millisecond delay. Invalid or past values return null/0
 * without inventing a provider window.
 */
export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  const raw = headerValue?.trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return Math.floor(seconds) * 1000;
  }
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, parsed - nowMs);
}

export function readRetryAfterHeaderMs(
  headers: Record<string, string> | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!headers) return null;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "retry-after") {
      return parseRetryAfterMs(value, nowMs);
    }
  }
  return null;
}

export function classifyResendFailure(input: {
  name?: unknown;
  statusCode?: number | null;
  headers?: Record<string, string> | null;
  nowMs?: number;
}): EmailDeliveryError {
  const status = typeof input.statusCode === "number" ? input.statusCode : null;
  const name = safeProviderErrorName(input.name);
  const retryAfterMs = readRetryAfterHeaderMs(input.headers, input.nowMs);
  const providerErrorName = name ?? "unknown";

  if (status === 429 || name === "rate_limit_exceeded") {
    return new EmailDeliveryError({
      message: "Email provider rate limit reached; delivery may be retried.",
      classification: "RETRYABLE",
      reason: "RATE_LIMITED",
      retryAfterMs,
      providerStatus: status,
      providerErrorName,
    });
  }

  if (
    status === 408 ||
    status === 425 ||
    (status !== null && status >= 500 && status <= 599)
  ) {
    return new EmailDeliveryError({
      message: "Temporary email provider failure; delivery may be retried.",
      classification: "RETRYABLE",
      reason: "RETRYABLE",
      retryAfterMs,
      providerStatus: status,
      providerErrorName,
    });
  }

  // Resend idempotency key conflict: same key with a different payload inside
  // the 24-hour retention window. Retrying unchanged cannot succeed.
  if (name === "invalid_idempotent_request") {
    return new EmailDeliveryError({
      message: "Email provider rejected an idempotency key with a different payload.",
      classification: "PERMANENT",
      reason: "IDEMPOTENCY_PAYLOAD_MISMATCH",
      retryAfterMs: null,
      providerStatus: status,
      providerErrorName: name,
    });
  }

  // A concurrent request with the same key is in progress; the outcome is not
  // confirmed for this request, so require reconciliation rather than retry.
  if (name === "concurrent_idempotent_requests") {
    return new EmailDeliveryError({
      message:
        "Email provider reported a concurrent idempotent request; manual reconciliation is required.",
      classification: "AMBIGUOUS",
      reason: "CONCURRENT_IDEMPOTENT",
      retryAfterMs: null,
      providerStatus: status,
      providerErrorName: name,
    });
  }

  // The installed SDK maps fetch/network failures to statusCode=null. For an
  // email POST this is ambiguous: the provider may have accepted the message.
  if (status === null) {
    return new EmailDeliveryError({
      message: "Email provider request failed without a confirmed response.",
      classification: "AMBIGUOUS",
      reason: "AMBIGUOUS",
      retryAfterMs: null,
      providerStatus: status,
      providerErrorName: name ?? "unknown",
    });
  }

  return new EmailDeliveryError({
    message: "Email provider rejected the message permanently.",
    classification: "PERMANENT",
    reason: "PERMANENT",
    retryAfterMs: null,
    providerStatus: status,
    providerErrorName,
  });
}
