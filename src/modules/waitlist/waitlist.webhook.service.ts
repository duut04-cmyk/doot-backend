import { Resend } from "resend";
import type { WaitlistConfirmationDeliveryStatus } from "@prisma/client";
import type { WebhookEventPayload } from "resend";
import { logger } from "../../config/logger.js";
import {
  WAITLIST_RESEND_EVENT_DELIVERY_STATUS as SUPPORTED_EVENT_STATUS,
  ingestWaitlistConfirmationDeliveryEvent,
  type IngestWaitlistConfirmationDeliveryEventResult,
} from "./waitlist.webhook.repository.js";

export class WaitlistWebhookError extends Error {
  constructor(
    message: string,
    readonly kind: "INVALID_SIGNATURE" | "MALFORMED_PAYLOAD" | "UNSUPPORTED_EVENT",
  ) {
    super(message);
    this.name = "WaitlistWebhookError";
  }
}

const verifier = new Resend("webhook-verify-only");

export function verifyWaitlistResendWebhookSignature(input: {
  rawBody: string;
  svixId: string;
  svixTimestamp: string;
  svixSignature: string;
  secret: string;
}): WebhookEventPayload {
  try {
    return verifier.webhooks.verify({
      payload: input.rawBody,
      headers: {
        id: input.svixId,
        timestamp: input.svixTimestamp,
        signature: input.svixSignature,
      },
      webhookSecret: input.secret,
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
    }
    throw new WaitlistWebhookError("Invalid webhook signature.", "INVALID_SIGNATURE");
  }
}

function parseIsoInstant(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export type ParsedWaitlistWebhookEvent = {
  svixId: string;
  eventType: string;
  providerEmailId: string | null;
  occurredAt: Date;
  deliveryStatus: WaitlistConfirmationDeliveryStatus;
};

export function parseVerifiedWaitlistResendWebhook(input: {
  rawBody: string;
  svixId: string;
  svixTimestamp: string;
  svixSignature: string;
  secret: string;
}): ParsedWaitlistWebhookEvent {
  verifyWaitlistResendWebhookSignature(input);

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody) as unknown;
  } catch {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  const record = payload as Record<string, unknown>;
  const eventType = typeof record.type === "string" ? record.type : null;
  if (!eventType) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  const deliveryStatus = SUPPORTED_EVENT_STATUS[eventType];
  if (!deliveryStatus) {
    throw new WaitlistWebhookError(
      `Unsupported webhook event type: ${eventType}`,
      "UNSUPPORTED_EVENT",
    );
  }
  const data = record.data;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  const dataRecord = data as Record<string, unknown>;
  const providerEmailId =
    typeof dataRecord.email_id === "string" && dataRecord.email_id.trim().length > 0
      ? dataRecord.email_id.trim()
      : null;
  if (!providerEmailId || providerEmailId.length > 256) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  const occurredAt =
    parseIsoInstant(dataRecord.created_at) ?? parseIsoInstant(record.created_at);
  if (!occurredAt) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }
  if (!input.svixId.trim() || input.svixId.length > 256) {
    throw new WaitlistWebhookError("Malformed webhook payload.", "MALFORMED_PAYLOAD");
  }

  return {
    svixId: input.svixId,
    eventType,
    providerEmailId,
    occurredAt,
    deliveryStatus,
  };
}

export async function handleVerifiedWaitlistResendWebhook(input: {
  rawBody: string;
  svixId: string;
  svixTimestamp: string;
  svixSignature: string;
  secret: string;
}): Promise<
  IngestWaitlistConfirmationDeliveryEventResult & {
    ignored?: boolean;
    eventType?: string;
  }
> {
  let parsed: ParsedWaitlistWebhookEvent;
  try {
    parsed = parseVerifiedWaitlistResendWebhook(input);
  } catch (error) {
    if (error instanceof WaitlistWebhookError && error.kind === "UNSUPPORTED_EVENT") {
      logger.info(
        { svixId: input.svixId },
        "waitlist_resend_webhook_ignored_unsupported_event",
      );
      return {
        duplicate: false,
        applied: false,
        registrationId: null,
        deliveryStatus: null,
        ignored: true,
      };
    }
    throw error;
  }

  const result = await ingestWaitlistConfirmationDeliveryEvent({
    svixId: parsed.svixId,
    eventType: parsed.eventType,
    providerEmailId: parsed.providerEmailId,
    occurredAt: parsed.occurredAt,
    deliveryStatus: parsed.deliveryStatus,
  });
  logger.info(
    {
      eventType: parsed.eventType,
      duplicate: result.duplicate,
      applied: result.applied,
      unmatched: result.registrationId === null,
      registrationIdPresent: result.registrationId !== null,
      deliveryStatus: result.deliveryStatus,
    },
    "waitlist_resend_webhook_processed",
  );
  return { ...result, eventType: parsed.eventType };
}
