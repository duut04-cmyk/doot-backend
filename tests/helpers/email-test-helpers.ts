import { vi } from "vitest";
import type {
  EmailSender,
  WaitlistCampaignEmailSender,
  WaitlistConfirmationEmailSender,
} from "../../src/infrastructure/email/email.service.js";

export function createNoopEmailSender(overrides?: Partial<EmailSender>): EmailSender {
  return {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetOtpEmail: vi.fn(async () => undefined),
    sendPickupOtpEmail: vi.fn(async () => undefined),
    sendDeliveryOtpEmail: vi.fn(async () => undefined),
    ...overrides,
  };
}

export function createNoopWaitlistConfirmationEmailSender(
  overrides?: Partial<WaitlistConfirmationEmailSender>,
): WaitlistConfirmationEmailSender {
  return {
    sendWaitlistConfirmationEmail: vi.fn(async () => ({
      providerMessageId: null,
    })),
    ...overrides,
  };
}

export function createNoopWaitlistCampaignEmailSender(
  overrides?: Partial<WaitlistCampaignEmailSender>,
): WaitlistCampaignEmailSender {
  return {
    sendWaitlistCampaignEmail: vi.fn(async () => ({
      providerMessageId: null,
    })),
    ...overrides,
  };
}
