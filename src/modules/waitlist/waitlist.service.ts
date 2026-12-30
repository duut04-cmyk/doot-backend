import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import { emailService } from "../../infrastructure/email/email.service.js";
import { emailDomain } from "../auth/auth.crypto.js";
import { WAITLIST_DEFAULT_SOURCE } from "./waitlist.constants.js";
import {
  waitlistSettingsService,
  type WaitlistOperationalSettingsProvider,
} from "./waitlist.settings.service.js";
import {
  WaitlistDirectConfirmationEmailDelivery,
  type WaitlistDirectEmailOutcome,
} from "./waitlist.direct-email.service.js";
import {
  normalizeWaitlistEmail,
  resolveWaitlistRegistrationEligibilityStatus,
} from "./waitlist.policy.js";
import {
  waitlistRegistrationRepository,
  type IWaitlistRegistrationRepository,
} from "./waitlist.registration.repository.js";
import {
  isAtOrBeforeWaitlistRegistrationCutoff,
  resolveWaitlistPromotionWindow,
} from "./waitlist.time.js";

export type WaitlistRegistrationStatus = "REGISTERED" | "ALREADY_REGISTERED";
export type WaitlistConfirmationEmailStatus = WaitlistDirectEmailOutcome | "NOT_SENT";

export type WaitlistRegistrationResult = {
  success: true;
  data: {
    status: WaitlistRegistrationStatus;
    confirmationEmail: WaitlistConfirmationEmailStatus;
  };
  message: string;
};

type DirectEmailDelivery = Pick<
  WaitlistDirectConfirmationEmailDelivery,
  "deliverForRegistration"
>;

const CONFIRMATION_EMAIL_MESSAGE: Record<WaitlistDirectEmailOutcome, string> = {
  ACCEPTED:
    "You're on the waitlist. Your confirmation email has been accepted for sending.",
  FAILED:
    "You're on the waitlist. Your registration is confirmed, but we couldn't send the confirmation email right now.",
  RECONCILIATION_REQUIRED:
    "You're on the waitlist. Your registration is confirmed, but we couldn't confirm whether the confirmation email was sent. Please do not register again.",
};
const DUPLICATE_REGISTRATION_MESSAGE =
  "This email is already registered for the waitlist. No new confirmation email was sent.";

const DEFAULT_OPERATIONAL_SETTINGS: WaitlistOperationalSettingsProvider = {
  async getSettings() {
    return { registrationEnabled: true, confirmationEmailsEnabled: true };
  },
};

const CONFIRMATION_EMAIL_DISABLED_MESSAGE =
  "You're on the waitlist. Confirmation emails are currently paused by an administrator.";

export class WaitlistService {
  private readonly directEmailDelivery: DirectEmailDelivery;

  constructor(
    private readonly repository: IWaitlistRegistrationRepository = waitlistRegistrationRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly settingsProvider: WaitlistOperationalSettingsProvider = DEFAULT_OPERATIONAL_SETTINGS,
    directEmailDelivery?: DirectEmailDelivery,
  ) {
    this.directEmailDelivery =
      directEmailDelivery ??
      new WaitlistDirectConfirmationEmailDelivery(repository, emailService, now);
  }

  async register(input: {
    name: string;
    email: string;
    source?: string;
  }): Promise<WaitlistRegistrationResult> {
    const name = input.name.trim();
    const email = normalizeWaitlistEmail(input.email);
    const source = input.source?.trim() || WAITLIST_DEFAULT_SOURCE;
    const registeredAt = this.now();

    let operationalSettings = {
      registrationEnabled: true,
      confirmationEmailsEnabled: true,
    };
    try {
      operationalSettings = await this.settingsProvider.getSettings();
    } catch {
      // Settings storage unavailability must not make registration silently fail open/closed;
      // keep deployment-level behavior (cutoff + email enabled) until storage recovers.
      logger.warn({}, "waitlist_operational_settings_fallback_defaults");
    }
    if (
      !operationalSettings.registrationEnabled ||
      !isAtOrBeforeWaitlistRegistrationCutoff(registeredAt)
    ) {
      throw new AppError("Waitlist registration is closed.", {
        statusCode: 410,
        code: ErrorCodes.WAITLIST_REGISTRATION_CLOSED,
      });
    }

    const promotionWindow = resolveWaitlistPromotionWindow();
    const eligibilityStatus = resolveWaitlistRegistrationEligibilityStatus({
      registeredAt,
      status: "REGISTERED",
    });

    const created = await this.repository.createRegistration({
      name,
      email,
      source,
      eligibilityStatus,
      registeredAt,
      promotionStartsAt: promotionWindow.startsAt,
      promotionEndsAt: promotionWindow.endsAt,
      confirmationEmailEnabled: operationalSettings.confirmationEmailsEnabled,
    });

    if (created.outcome === "DUPLICATE") {
      logger.info(
        { emailDomain: emailDomain(email) },
        "waitlist_registration_duplicate",
      );
      return {
        success: true,
        data: {
          status: "ALREADY_REGISTERED",
          confirmationEmail: "NOT_SENT",
        },
        message: DUPLICATE_REGISTRATION_MESSAGE,
      };
    }

    logger.info(
      {
        registrationId: created.registration.id,
        emailDomain: emailDomain(email),
        eligibilityStatus,
        confirmationEmailEnabled: operationalSettings.confirmationEmailsEnabled,
      },
      "waitlist_registration_created",
    );

    if (!operationalSettings.confirmationEmailsEnabled) {
      logger.info(
        { registrationId: created.registration.id, emailDomain: emailDomain(email) },
        "waitlist_registration_confirmation_email_disabled",
      );
      return {
        success: true,
        data: { status: "REGISTERED", confirmationEmail: "NOT_SENT" },
        message: CONFIRMATION_EMAIL_DISABLED_MESSAGE,
      };
    }

    let confirmationEmail: WaitlistDirectEmailOutcome;
    try {
      confirmationEmail = await this.directEmailDelivery.deliverForRegistration(
        created.registration,
      );
    } catch (error) {
      logger.error(
        {
          registrationId: created.registration.id,
          emailDomain: emailDomain(email),
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_direct_confirmation_email_unhandled_error",
      );
      confirmationEmail = "RECONCILIATION_REQUIRED";
    }

    logger.info(
      {
        registrationId: created.registration.id,
        emailDomain: emailDomain(email),
        confirmationEmail,
      },
      "waitlist_registration_direct_email_outcome",
    );

    return {
      success: true,
      data: {
        status: "REGISTERED",
        confirmationEmail,
      },
      message: CONFIRMATION_EMAIL_MESSAGE[confirmationEmail],
    };
  }
}

export const waitlistService = new WaitlistService(
  waitlistRegistrationRepository,
  undefined,
  waitlistSettingsService,
);
