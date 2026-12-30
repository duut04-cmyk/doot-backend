import type { WaitlistEligibilityStatus } from "@prisma/client";
import { env, getEmailFromAddress, OTP_EXPIRY_SECONDS } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import { EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES } from "../../modules/auth/auth.constants.js";
import { emailDomain } from "../../modules/auth/auth.crypto.js";
import { normalizeResendProviderMessageId, sendWithResend } from "./resend.client.js";
import { EmailDeliveryError } from "./email-delivery.error.js";
import {
  computeWaitlistConfirmationPayloadFingerprint,
  type WaitlistConfirmationEmailPayload,
} from "../../modules/waitlist/waitlist.confirmation-email.policy.js";
import { buildPasswordResetOtpEmail } from "./templates/password-reset-otp-email.js";
import { buildDeliveryOtpEmail } from "./templates/delivery-otp-email.js";
import { buildPickupOtpEmail } from "./templates/pickup-otp-email.js";
import { buildVerificationEmail } from "./templates/verification-email.js";
import { buildWaitlistConfirmationEmail } from "./templates/waitlist-confirmation-email.js";
import { buildWaitlistCampaignEmail } from "./templates/waitlist-campaign-email.js";

export type SendVerificationEmailInput = {
  to: string;
  recipientName: string;
  otp: string;
};

export type SendPasswordResetOtpEmailInput = {
  to: string;
  recipientName: string;
  otp: string;
};

export type SendPickupOtpEmailInput = {
  to: string;
  recipientName: string;
  deliveryReference: string;
  otp: string;
};

export type SendDeliveryOtpEmailInput = {
  to: string;
  recipientName: string;
  deliveryReference: string;
  otp: string;
};

export type SendWaitlistConfirmationEmailInput = {
  to: string;
  recipientName: string;
  registrationId: string;
  /** Persisted registration eligibility; missing/null/unknown renders neutral copy. */
  eligibilityStatus?: WaitlistEligibilityStatus | null;
  /** Persisted registration promotion window; preserve historical terms in copy. */
  promotionStartsAt?: Date | string | null;
  promotionEndsAt?: Date | string | null;
};

export type SendWaitlistConfirmationEmailResult = {
  providerMessageId: string | null;
};

/** Deterministic per-job Resend idempotency key (never includes attempt/time). */
export function buildWaitlistConfirmationIdempotencyKey(
  registrationId: string,
): string {
  return `waitlist-confirmation-${registrationId}`;
}

export function buildWaitlistConfirmationEmailPayload(
  input: SendWaitlistConfirmationEmailInput,
): WaitlistConfirmationEmailPayload {
  const from = getEmailFromAddress();
  if (!env.RESEND_API_KEY || !from) {
    logger.error(
      { emailDomain: emailDomain(input.to) },
      "waitlist confirmation email failed: missing Resend configuration",
    );
    throw new EmailDeliveryError({
      message: "Unable to send waitlist confirmation email at this time",
      classification: "PERMANENT",
      reason: "PERMANENT",
    });
  }

  let content: ReturnType<typeof buildWaitlistConfirmationEmail>;
  try {
    content = buildWaitlistConfirmationEmail({
      appName: env.APP_NAME,
      recipientName: input.recipientName,
      eligibilityStatus: input.eligibilityStatus,
      promotionStartsAt: input.promotionStartsAt,
      promotionEndsAt: input.promotionEndsAt,
    });
  } catch (error) {
    logger.error(
      { emailDomain: emailDomain(input.to) },
      "waitlist confirmation email template failed",
    );
    throw new EmailDeliveryError({
      message: "Unable to send waitlist confirmation email at this time",
      classification: "PERMANENT",
      reason: "PERMANENT",
      cause: error,
    });
  }

  return {
    from,
    to: input.to,
    subject: content.subject,
    html: content.html,
    text: content.text,
  };
}

export interface WaitlistConfirmationEmailSender {
  sendWaitlistConfirmationEmail(
    input: SendWaitlistConfirmationEmailInput,
  ): Promise<SendWaitlistConfirmationEmailResult>;
  /**
   * Fingerprint of the immutable rendered provider payload for a logical job.
   * Fake senders in unit tests may omit this; the worker uses a deterministic
   * input fingerprint fallback only when the method is absent.
   */
  fingerprintWaitlistConfirmationEmail?(
    input: SendWaitlistConfirmationEmailInput,
  ): string;
}

export type SendWaitlistCampaignEmailInput = {
  to: string;
  campaignId: string;
  recipientId: string;
  campaignName: string;
  subject: string;
  body: string;
  /** Persisted recipient registration promotion window; preserves historical terms. */
  promotionStartsAt?: Date | string | null;
  promotionEndsAt?: Date | string | null;
};

export type SendWaitlistCampaignEmailResult = {
  providerMessageId: string | null;
};

export interface WaitlistCampaignEmailSender {
  sendWaitlistCampaignEmail(
    input: SendWaitlistCampaignEmailInput,
  ): Promise<SendWaitlistCampaignEmailResult>;
}

export interface EmailSender {
  sendVerificationEmail(input: SendVerificationEmailInput): Promise<void>;
  sendPasswordResetOtpEmail(input: SendPasswordResetOtpEmailInput): Promise<void>;
  sendPickupOtpEmail(input: SendPickupOtpEmailInput): Promise<void>;
  sendDeliveryOtpEmail(input: SendDeliveryOtpEmailInput): Promise<void>;
}

export class EmailService
  implements EmailSender, WaitlistConfirmationEmailSender, WaitlistCampaignEmailSender
{
  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    const from = getEmailFromAddress();
    if (!env.RESEND_API_KEY || !from) {
      logger.error(
        { emailDomain: emailDomain(input.to) },
        "email delivery failed: missing Resend configuration",
      );
      throw new AppError("Unable to send verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      });
    }

    const content = buildVerificationEmail({
      appName: env.APP_NAME,
      recipientName: input.recipientName,
      otp: input.otp,
      expiryMinutes: EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES,
    });

    try {
      await sendWithResend({
        from,
        to: input.to,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });
      logger.info({ emailDomain: emailDomain(input.to) }, "verification email sent");
    } catch (error) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          err:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : { message: "unknown email provider error" },
        },
        "email delivery failed",
      );
      throw new AppError("Unable to send verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
        cause: error,
      });
    }
  }

  async sendPasswordResetOtpEmail(
    input: SendPasswordResetOtpEmailInput,
  ): Promise<void> {
    const from = getEmailFromAddress();
    if (!env.RESEND_API_KEY || !from) {
      logger.error(
        { emailDomain: emailDomain(input.to) },
        "email delivery failed: missing Resend configuration",
      );
      throw new AppError("Unable to send password reset email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      });
    }

    const expiryMinutes = Math.max(1, Math.ceil(OTP_EXPIRY_SECONDS / 60));
    const content = buildPasswordResetOtpEmail({
      appName: env.APP_NAME,
      recipientName: input.recipientName,
      otp: input.otp,
      expiryMinutes,
    });

    try {
      await sendWithResend({
        from,
        to: input.to,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });
      logger.info(
        { emailDomain: emailDomain(input.to) },
        "password_reset_otp_email_sent",
      );
    } catch (error) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          err:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : { message: "unknown email provider error" },
        },
        "email delivery failed",
      );
      throw new AppError("Unable to send password reset email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
        cause: error,
      });
    }
  }

  async sendPickupOtpEmail(input: SendPickupOtpEmailInput): Promise<void> {
    const from = getEmailFromAddress();
    if (!env.RESEND_API_KEY || !from) {
      logger.error(
        { emailDomain: emailDomain(input.to) },
        "email delivery failed: missing Resend configuration",
      );
      throw new AppError("Unable to send pickup verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      });
    }

    const expiryMinutes = Math.max(1, Math.ceil(OTP_EXPIRY_SECONDS / 60));
    const content = buildPickupOtpEmail({
      appName: env.APP_NAME,
      recipientName: input.recipientName,
      deliveryReference: input.deliveryReference,
      otp: input.otp,
      expiryMinutes,
    });

    try {
      await sendWithResend({
        from,
        to: input.to,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });
      logger.info(
        {
          emailDomain: emailDomain(input.to),
          deliveryReference: input.deliveryReference,
        },
        "pickup_otp_email_sent",
      );
    } catch (error) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          deliveryReference: input.deliveryReference,
          err:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : { message: "unknown email provider error" },
        },
        "email delivery failed",
      );
      throw new AppError("Unable to send pickup verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
        cause: error,
      });
    }
  }

  async sendDeliveryOtpEmail(input: SendDeliveryOtpEmailInput): Promise<void> {
    const from = getEmailFromAddress();
    if (!env.RESEND_API_KEY || !from) {
      logger.error(
        { emailDomain: emailDomain(input.to) },
        "email delivery failed: missing Resend configuration",
      );
      throw new AppError("Unable to send delivery verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      });
    }

    const expiryMinutes = Math.max(1, Math.ceil(OTP_EXPIRY_SECONDS / 60));
    const content = buildDeliveryOtpEmail({
      appName: env.APP_NAME,
      recipientName: input.recipientName,
      deliveryReference: input.deliveryReference,
      otp: input.otp,
      expiryMinutes,
    });

    try {
      await sendWithResend({
        from,
        to: input.to,
        subject: content.subject,
        html: content.html,
        text: content.text,
      });
      logger.info(
        {
          emailDomain: emailDomain(input.to),
          deliveryReference: input.deliveryReference,
        },
        "delivery_otp_email_sent",
      );
    } catch (error) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          deliveryReference: input.deliveryReference,
          err:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : { message: "unknown email provider error" },
        },
        "email delivery failed",
      );
      throw new AppError("Unable to send delivery verification email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
        cause: error,
      });
    }
  }

  fingerprintWaitlistConfirmationEmail(
    input: SendWaitlistConfirmationEmailInput,
  ): string {
    return computeWaitlistConfirmationPayloadFingerprint(
      buildWaitlistConfirmationEmailPayload(input),
    );
  }

  async sendWaitlistConfirmationEmail(
    input: SendWaitlistConfirmationEmailInput,
  ): Promise<SendWaitlistConfirmationEmailResult> {
    const payload = buildWaitlistConfirmationEmailPayload(input);

    try {
      const providerMessageId = normalizeResendProviderMessageId(
        await sendWithResend({
          ...payload,
          // Stable per-registration key lets the provider deduplicate retries if
          // the process crashes after Resend accepts but before SENT is recorded.
          idempotencyKey: buildWaitlistConfirmationIdempotencyKey(input.registrationId),
        }),
      );
      if (!providerMessageId) {
        logger.warn(
          {
            emailDomain: emailDomain(input.to),
            providerMessageIdPresent: false,
          },
          "waitlist_confirmation_email_provider_id_missing",
        );
        throw new EmailDeliveryError({
          message:
            "Email provider returned a success response without a valid message ID; delivery outcome is ambiguous.",
          classification: "AMBIGUOUS",
          reason: "AMBIGUOUS",
          providerErrorName: "invalid_provider_response",
        });
      }
      logger.info(
        {
          emailDomain: emailDomain(input.to),
          providerMessageIdPresent: true,
          providerMessageId,
          providerAcceptance: "ACCEPTED",
          deliveryConfirmed: false,
          deliveryStatus: "UNKNOWN",
        },
        "waitlist_confirmation_email_sent",
      );
      return { providerMessageId };
    } catch (error) {
      const deliveryError =
        error instanceof EmailDeliveryError
          ? error
          : new EmailDeliveryError({
              message: "Unable to send waitlist confirmation email at this time",
              classification: "RETRYABLE",
              reason: "RETRYABLE",
              cause: error,
            });
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          errorName: deliveryError.name,
          providerErrorName: deliveryError.providerErrorName,
          classification: deliveryError.classification,
        },
        "waitlist confirmation email delivery failed",
      );
      throw new EmailDeliveryError({
        message: "Unable to send waitlist confirmation email at this time",
        classification: deliveryError.classification,
        reason: deliveryError.reason,
        retryAfterMs: deliveryError.retryAfterMs,
        providerStatus: deliveryError.providerStatus,
        providerErrorName: deliveryError.providerErrorName,
        cause: error,
      });
    }
  }

  async sendWaitlistCampaignEmail(
    input: SendWaitlistCampaignEmailInput,
  ): Promise<SendWaitlistCampaignEmailResult> {
    const from = getEmailFromAddress();
    if (!env.RESEND_API_KEY || !from) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          campaignId: input.campaignId,
          recipientId: input.recipientId,
        },
        "waitlist campaign email failed: missing Resend configuration",
      );
      throw new AppError("Unable to send waitlist campaign email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      });
    }

    const content = buildWaitlistCampaignEmail({
      appName: env.APP_NAME,
      campaignName: input.campaignName,
      subject: input.subject,
      body: input.body,
      promotionStartsAt: input.promotionStartsAt,
      promotionEndsAt: input.promotionEndsAt,
    });

    try {
      const providerMessageId = await sendWithResend({
        from,
        to: input.to,
        subject: content.subject,
        html: content.html,
        text: content.text,
        // Stable per-recipient key preserves provider idempotency across retries.
        idempotencyKey: `waitlist-campaign-${input.campaignId}-${input.recipientId}`,
      });
      logger.info(
        {
          emailDomain: emailDomain(input.to),
          campaignId: input.campaignId,
          recipientId: input.recipientId,
          providerMessageIdPresent: Boolean(providerMessageId),
        },
        "waitlist_campaign_email_sent",
      );
      return { providerMessageId };
    } catch (error) {
      logger.error(
        {
          emailDomain: emailDomain(input.to),
          campaignId: input.campaignId,
          recipientId: input.recipientId,
          err:
            error instanceof Error
              ? { name: error.name }
              : { name: "unknown_email_provider_error" },
        },
        "waitlist campaign email delivery failed",
      );
      throw new AppError("Unable to send waitlist campaign email at this time", {
        statusCode: 503,
        code: ErrorCodes.EMAIL_DELIVERY_FAILED,
        cause: error,
      });
    }
  }
}

export const emailService = new EmailService();
