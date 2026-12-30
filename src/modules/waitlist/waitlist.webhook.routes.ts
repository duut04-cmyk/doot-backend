import type { Request, Response } from "express";
import { Router } from "express";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import {
  WaitlistWebhookError,
  handleVerifiedWaitlistResendWebhook,
} from "./waitlist.webhook.service.js";

function readHeader(req: Request, name: string): string | null {
  const value = req.headers[name];
  if (typeof value === "string" && value.trim().length > 0) return value.trim();
  return null;
}

export function createWaitlistResendWebhookRouter(options?: {
  enabled?: boolean;
  secret?: string | null;
}): Router {
  const router = Router();

  router.post("/resend", async (req: Request, res: Response): Promise<void> => {
    const requestId = req.requestId ?? "unknown";
    const enabled = options?.enabled ?? env.WAITLIST_RESEND_WEBHOOK_ENABLED;
    const secret =
      options?.secret !== undefined
        ? options.secret
        : (env.RESEND_WEBHOOK_SECRET ?? null);
    if (!enabled) {
      res.status(404).json({
        success: false,
        error: {
          code: ErrorCodes.NOT_FOUND,
          message: "Not found.",
        },
        requestId,
      });
      return;
    }
    if (!secret) {
      res.status(503).json({
        success: false,
        error: {
          code: ErrorCodes.SERVICE_UNAVAILABLE,
          message: "Webhook processing is not configured.",
        },
        requestId,
      });
      return;
    }
    const rawBody = req.rawBody?.toString("utf8") ?? "";
    const svixId = readHeader(req, "svix-id");
    const svixTimestamp = readHeader(req, "svix-timestamp");
    const svixSignature = readHeader(req, "svix-signature");
    if (!rawBody || !svixId || !svixTimestamp || !svixSignature) {
      res.status(400).json({
        success: false,
        error: {
          code: ErrorCodes.VALIDATION_ERROR,
          message: "Missing required webhook signature headers or body.",
        },
        requestId,
      });
      return;
    }

    try {
      const result = await handleVerifiedWaitlistResendWebhook({
        rawBody,
        svixId,
        svixTimestamp,
        svixSignature,
        secret,
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      if (error instanceof WaitlistWebhookError) {
        logger.warn(
          { requestId, reason: error.kind },
          "waitlist_resend_webhook_rejected",
        );
        if (error.kind === "INVALID_SIGNATURE") {
          res.status(401).json({
            success: false,
            error: {
              code: "INVALID_WAITLIST_WEBHOOK_SIGNATURE",
              message: "Invalid webhook signature.",
            },
            requestId,
          });
          return;
        }
        res.status(400).json({
          success: false,
          error: {
            code: ErrorCodes.VALIDATION_ERROR,
            message: "Malformed webhook payload.",
          },
          requestId,
        });
        return;
      }
      res.status(500).json({
        success: false,
        error: {
          code: ErrorCodes.INTERNAL_ERROR,
          message: "Unable to process webhook event.",
        },
        requestId,
      });
    }
  });

  return router;
}
