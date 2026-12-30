import { logger } from "../../config/logger.js";
import { EmailDeliveryError } from "../../infrastructure/email/email-delivery.error.js";
import {
  emailService,
  type WaitlistConfirmationEmailSender,
} from "../../infrastructure/email/email.service.js";
import { normalizeResendProviderMessageId } from "../../infrastructure/email/resend.client.js";
import { emailDomain } from "../auth/auth.crypto.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  buildWaitlistConfirmationEmailFailureMessage,
} from "./waitlist.confirmation-email.failures.js";
import { buildWaitlistConfirmationFallbackFingerprint } from "./waitlist.confirmation-email.policy.js";
import {
  generateWaitlistConfirmationClaimToken,
  waitlistRegistrationRepository,
  type IWaitlistRegistrationRepository,
} from "./waitlist.registration.repository.js";
import { resolveWaitlistRegistrationCutoffAt } from "./waitlist.time.js";

export type WaitlistDirectEmailOutcome =
  "ACCEPTED" | "FAILED" | "RECONCILIATION_REQUIRED";

export type WaitlistDirectEmailTarget = {
  id: string;
  email: string;
  name: string;
  eligibilityStatus: "ELIGIBLE" | "INELIGIBLE";
  promotionStartsAt: Date;
  promotionEndsAt: Date;
};

type DeliveryFailureClassification = "RETRYABLE" | "PERMANENT" | "AMBIGUOUS";

type DirectDeliveryFailure = {
  classification: DeliveryFailureClassification;
  errorCode: string;
};

function classifyDirectDeliveryFailure(error: unknown): DirectDeliveryFailure {
  if (error instanceof EmailDeliveryError) {
    if (error.classification === "RETRYABLE") {
      return {
        classification: "RETRYABLE",
        errorCode:
          error.reason === "RATE_LIMITED"
            ? WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RATE_LIMITED
            : WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RETRYABLE,
      };
    }
    if (error.classification === "PERMANENT") {
      return {
        classification: "PERMANENT",
        errorCode:
          error.reason === "IDEMPOTENCY_PAYLOAD_MISMATCH"
            ? WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PAYLOAD_MISMATCH
            : WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PERMANENT,
      };
    }
    if (error.reason === "CONCURRENT_IDEMPOTENT") {
      return {
        classification: "AMBIGUOUS",
        errorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.CONCURRENT_AMBIGUOUS,
      };
    }
    if (error.reason === "TIMEOUT") {
      return {
        classification: "AMBIGUOUS",
        errorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.TIMEOUT_AMBIGUOUS,
      };
    }
    return {
      classification: "AMBIGUOUS",
      errorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS,
    };
  }

  // Unknown/non-structured failures must not be reported as a confirmed
  // rejection or confirmed success: preserve them as ambiguous.
  return {
    classification: "AMBIGUOUS",
    errorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS,
  };
}

/**
 * Single-attempt direct confirmation email delivery used by the public
 * registration path.
 *
 * Registration persistence happens before this service is invoked. The service
 * atomically reserves the newly created registration row, persists submission
 * identity before contacting the provider, reuses the existing Resend-backed
 * EmailService, and persists the provider outcome with the existing ownership
 * and reconciliation fields. No background worker is required.
 */
export class WaitlistDirectConfirmationEmailDelivery {
  constructor(
    private readonly repository: IWaitlistRegistrationRepository = waitlistRegistrationRepository,
    private readonly emailSender: WaitlistConfirmationEmailSender = emailService,
    private readonly now: () => Date = () => new Date(),
    private readonly generateClaimToken: () => string = generateWaitlistConfirmationClaimToken,
  ) {}

  async deliverForRegistration(
    registration: WaitlistDirectEmailTarget,
  ): Promise<WaitlistDirectEmailOutcome> {
    const claimToken = this.generateClaimToken();
    const startedAt = this.now();

    try {
      const claimed = await this.repository.claimDirectConfirmationEmail({
        id: registration.id,
        now: startedAt,
        claimToken,
      });
      if (!claimed) {
        logger.warn(
          {
            registrationId: registration.id,
            emailDomain: emailDomain(registration.email),
          },
          "waitlist_confirmation_email_direct_claim_unavailable",
        );
        return "RECONCILIATION_REQUIRED";
      }
    } catch (error) {
      logger.error(
        {
          registrationId: registration.id,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_confirmation_email_direct_claim_failed",
      );
      return "RECONCILIATION_REQUIRED";
    }

    const sendInput = {
      to: registration.email,
      recipientName: registration.name,
      registrationId: registration.id,
      eligibilityStatus: registration.eligibilityStatus,
      promotionStartsAt: registration.promotionStartsAt,
      promotionEndsAt: registration.promotionEndsAt,
    };

    let payloadFingerprint: string;
    try {
      payloadFingerprint = this.emailSender.fingerprintWaitlistConfirmationEmail
        ? this.emailSender.fingerprintWaitlistConfirmationEmail(sendInput)
        : buildWaitlistConfirmationFallbackFingerprint(sendInput);
    } catch (error) {
      return this.handleFailure(registration.id, claimToken, error);
    }

    let prepared;
    try {
      prepared = await this.repository.prepareConfirmationEmailSubmission({
        id: registration.id,
        claimToken,
        now: this.now(),
        cutoffAt: resolveWaitlistRegistrationCutoffAt(),
        payloadFingerprint,
      });
    } catch (error) {
      logger.error(
        {
          registrationId: registration.id,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_confirmation_email_direct_prepare_failed",
      );
      return "RECONCILIATION_REQUIRED";
    }

    if (prepared.outcome === "NOT_OWNED") {
      return "RECONCILIATION_REQUIRED";
    }
    if (prepared.outcome === "BLOCKED") {
      logger.info(
        { registrationId: registration.id, blockedReason: prepared.reason },
        "waitlist_confirmation_email_direct_blocked_before_submission",
      );
      return "FAILED";
    }

    let sendResult: { providerMessageId: string | null } | undefined;
    try {
      sendResult = await this.emailSender.sendWaitlistConfirmationEmail({
        to: prepared.recipient.email,
        recipientName: prepared.recipient.name,
        registrationId: registration.id,
        eligibilityStatus: prepared.recipient.eligibilityStatus,
        promotionStartsAt: prepared.recipient.promotionStartsAt,
        promotionEndsAt: prepared.recipient.promotionEndsAt,
      });
    } catch (error) {
      return this.handleFailure(registration.id, claimToken, error);
    }

    const providerMessageId = normalizeResendProviderMessageId(
      sendResult?.providerMessageId,
    );
    if (!providerMessageId) {
      logger.warn(
        {
          registrationId: registration.id,
          emailDomain: emailDomain(registration.email),
          providerMessageIdPresent: false,
        },
        "waitlist_confirmation_email_direct_provider_id_missing",
      );
      return this.handleFailure(
        registration.id,
        claimToken,
        new EmailDeliveryError({
          message:
            "Email provider returned a success response without a valid message ID; delivery outcome is ambiguous.",
          classification: "AMBIGUOUS",
          reason: "AMBIGUOUS",
          providerErrorName: "invalid_provider_response",
        }),
      );
    }

    const sentAt = this.now();
    try {
      const updated = await this.repository.markConfirmationEmailSent({
        id: registration.id,
        claimToken,
        sentAt,
        providerMessageId,
      });
      if (!updated) {
        logger.warn(
          {
            registrationId: registration.id,
            emailDomain: emailDomain(registration.email),
          },
          "waitlist_confirmation_email_direct_completion_lost_claim",
        );
        return "RECONCILIATION_REQUIRED";
      }
      logger.info(
        {
          registrationId: registration.id,
          emailDomain: emailDomain(registration.email),
          providerMessageIdPresent: true,
          providerAcceptance: "ACCEPTED",
          deliveryConfirmed: false,
          deliveryStatus: "UNKNOWN",
        },
        "waitlist_confirmation_email_direct_sent",
      );
      return "ACCEPTED";
    } catch (error) {
      logger.error(
        {
          registrationId: registration.id,
          emailDomain: emailDomain(registration.email),
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_confirmation_email_direct_completion_failed",
      );
      // Provider acceptance is known in memory. Try to persist an explicit
      // reconciliation-required state, never claiming the email was not sent.
      try {
        const reconciliationCode =
          WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED;
        await this.repository.markConfirmationEmailFailed({
          id: registration.id,
          claimToken,
          errorCode: reconciliationCode,
          errorMessage:
            buildWaitlistConfirmationEmailFailureMessage(reconciliationCode),
          providerMessageId,
          sentAt,
        });
      } catch (fallbackError) {
        logger.error(
          {
            registrationId: registration.id,
            err: fallbackError instanceof Error ? fallbackError.message : "unknown",
          },
          "waitlist_confirmation_email_direct_reconciliation_persist_failed",
        );
      }
      return "RECONCILIATION_REQUIRED";
    }
  }

  async deliverForRegistrationId(
    registrationId: string,
  ): Promise<WaitlistDirectEmailOutcome> {
    let registration;
    try {
      registration =
        await this.repository.findRegistrationForDirectEmail(registrationId);
    } catch (error) {
      logger.error(
        {
          registrationId,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_confirmation_email_direct_registration_lookup_failed",
      );
      return "RECONCILIATION_REQUIRED";
    }
    if (!registration) return "FAILED";
    return this.deliverForRegistration(registration);
  }

  private async handleFailure(
    registrationId: string,
    claimToken: string,
    error: unknown,
  ): Promise<WaitlistDirectEmailOutcome> {
    const failure = classifyDirectDeliveryFailure(error);
    logger.warn(
      {
        registrationId,
        classification: failure.classification,
        failureCode: failure.errorCode,
        providerErrorName:
          error instanceof EmailDeliveryError ? error.providerErrorName : null,
        retryAfterPresent:
          error instanceof EmailDeliveryError && error.retryAfterMs !== null,
        err: error instanceof Error ? error.name : "unknown",
      },
      "waitlist_confirmation_email_direct_failed",
    );

    try {
      const errorMessage = buildWaitlistConfirmationEmailFailureMessage(
        failure.errorCode,
        { direct: true },
      );
      const updated = await this.repository.markConfirmationEmailFailed({
        id: registrationId,
        claimToken,
        errorCode: failure.errorCode,
        errorMessage,
      });
      if (!updated) {
        logger.warn(
          { registrationId },
          "waitlist_confirmation_email_direct_failure_lost_claim",
        );
        return "RECONCILIATION_REQUIRED";
      }
      return failure.classification === "AMBIGUOUS"
        ? "RECONCILIATION_REQUIRED"
        : "FAILED";
    } catch (updateError) {
      logger.error(
        {
          registrationId,
          err: updateError instanceof Error ? updateError.message : "unknown",
        },
        "waitlist_confirmation_email_direct_failure_update_failed",
      );
      return "RECONCILIATION_REQUIRED";
    }
  }
}

export const waitlistDirectConfirmationEmailDelivery =
  new WaitlistDirectConfirmationEmailDelivery();
