import { Resend } from "resend";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { EmailDeliveryError, classifyResendFailure } from "./email-delivery.error.js";

let resendClient: Resend | null = null;

const PROVIDER_MESSAGE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;

/**
 * Validates and normalizes a Resend message ID before it can be persisted as
 * provider-correlation evidence. Missing, blank, oversized, or malformed IDs
 * are rejected rather than silently stored as a successful delivery.
 */
export function normalizeResendProviderMessageId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!PROVIDER_MESSAGE_ID_PATTERN.test(normalized)) return null;
  return normalized;
}

function providerResponseShape(data: unknown): {
  providerResponseDataPresent: boolean;
  providerResponseIdType: string;
} {
  if (typeof data !== "object" || data === null) {
    return { providerResponseDataPresent: false, providerResponseIdType: "missing" };
  }
  if (!("id" in data)) {
    return { providerResponseDataPresent: true, providerResponseIdType: "missing" };
  }
  const id = (data as { id?: unknown }).id;
  return {
    providerResponseDataPresent: true,
    providerResponseIdType: id === null ? "null" : typeof id,
  };
}

export type ResendSendInput = {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Optional Resend Idempotency-Key header value for safe provider retries. */
  idempotencyKey?: string;
};

export type ResendSendOptions = {
  /** Override for tests; defaults to env.RESEND_SEND_TIMEOUT_MS. */
  timeoutMs?: number;
};

type ResendSendRequestOptions = NonNullable<Parameters<Resend["emails"]["send"]>[1]> & {
  signal?: AbortSignal;
};

/**
 * Provider-specific Resend client. Keep SDK usage out of services/controllers.
 */
export function getResendClient(): Resend {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  if (!resendClient) {
    resendClient = new Resend(env.RESEND_API_KEY);
  }

  return resendClient;
}

function timeoutError(): EmailDeliveryError {
  return new EmailDeliveryError({
    message: "Email provider request timed out; delivery outcome is ambiguous.",
    classification: "AMBIGUOUS",
    reason: "TIMEOUT",
  });
}

/**
 * Sends one email through Resend with a hard timeout. The installed SDK
 * forwards request options to the global fetch implementation, so an
 * AbortSignal bounds/cancels the underlying request where supported; a raced
 * timeout promise also bounds the worker even if a transport ignores abort.
 */
export async function sendWithResend(
  input: ResendSendInput,
  options: ResendSendOptions = {},
): Promise<string> {
  const client = getResendClient();
  const timeoutMs = options.timeoutMs ?? env.RESEND_SEND_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(timeoutError());
    }, timeoutMs);
    (timeoutTimer as { unref?: () => void }).unref?.();
  });

  const requestOptions: ResendSendRequestOptions = {
    signal: controller.signal,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
  };

  try {
    const sendPromise = client.emails.send(
      {
        from: input.from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      },
      requestOptions,
    );
    const result = await Promise.race([sendPromise, timeoutPromise]);

    if (result.error) {
      if (timedOut || controller.signal.aborted) {
        throw timeoutError();
      }
      throw classifyResendFailure({
        name: result.error.name,
        statusCode: result.error.statusCode,
        headers: result.headers,
      });
    }

    const data = (result as { data?: unknown }).data;
    const providerMessageId = normalizeResendProviderMessageId(
      typeof data === "object" && data !== null && "id" in data
        ? (data as { id?: unknown }).id
        : undefined,
    );
    if (!providerMessageId) {
      logger.warn(
        providerResponseShape(data),
        "resend_email_provider_response_malformed",
      );
      throw new EmailDeliveryError({
        message:
          "Email provider returned a success response without a valid message ID; delivery outcome is ambiguous.",
        classification: "AMBIGUOUS",
        reason: "AMBIGUOUS",
        providerErrorName: "invalid_provider_response",
      });
    }

    return providerMessageId;
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      throw error;
    }
    if (timedOut || controller.signal.aborted) {
      throw timeoutError();
    }
    throw new EmailDeliveryError({
      message: "Email provider request failed without a confirmed provider response.",
      classification: "AMBIGUOUS",
      reason: "AMBIGUOUS",
      cause: error,
    });
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
  }
}

/** Test helper to clear cached client between suites. */
export function resetResendClient(): void {
  resendClient = null;
}
