import type {
  Prisma,
  WaitlistEligibilityStatus,
  WaitlistRegistrationStatus,
} from "@prisma/client";
import { WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT } from "./waitlist.constants.js";
import {
  isAtOrBeforeWaitlistRegistrationCutoff,
  isWithinWaitlistPromotionWindow,
  resolveWaitlistPromotionWindow,
  resolveWaitlistRegistrationCutoffAt,
} from "./waitlist.time.js";
import type {
  WaitlistPricingPolicyResult,
  WaitlistRegistrationPolicyRecord,
} from "./waitlist.types.js";

/** Matches the auth/customer email normalization convention. */
export function normalizeWaitlistEmail(email: string): string {
  return email.trim().toLowerCase();
}

const WAITLIST_RECIPIENT_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Authoritative pre-send recipient validation for persisted registrations. */
export function isValidWaitlistRecipientEmail(email: unknown): email is string {
  if (typeof email !== "string") return false;
  const trimmed = email.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 320 &&
    trimmed === email &&
    WAITLIST_RECIPIENT_EMAIL_PATTERN.test(trimmed)
  );
}

/** Computes the eligibility status to persist for a registration. */
export function resolveWaitlistRegistrationEligibilityStatus(input: {
  registeredAt: Date;
  status?: WaitlistRegistrationStatus;
}): WaitlistEligibilityStatus {
  if (input.status !== undefined && input.status !== "REGISTERED") {
    return "INELIGIBLE";
  }
  return isAtOrBeforeWaitlistRegistrationCutoff(input.registeredAt)
    ? "ELIGIBLE"
    : "INELIGIBLE";
}

export type WaitlistPromotionPolicyStatus = "CURRENT_POLICY" | "HISTORICAL_STORED";

/**
 * Classifies a persisted registration promotion window against the current
 * policy window. Exact equality with the current window means the row was
 * created under the current policy; any other stored window is preserved
 * historical terms and must not be presented as the current policy window.
 */
export function classifyWaitlistPromotionPolicyStatus(input: {
  promotionStartsAt: Date;
  promotionEndsAt: Date;
}): WaitlistPromotionPolicyStatus {
  const currentWindow = resolveWaitlistPromotionWindow();
  return input.promotionStartsAt.getTime() === currentWindow.startsAt.getTime() &&
    input.promotionEndsAt.getTime() === currentWindow.endsAt.getTime()
    ? "CURRENT_POLICY"
    : "HISTORICAL_STORED";
}

/**
 * Approved audience policy for launch announcement campaigns.
 *
 * Only active (`REGISTERED`) registrations explicitly marked `ELIGIBLE` whose
 * registration timestamp is at or before the inclusive cutoff are included.
 * Unsubscribed, ineligible, and post-cutoff registrations are excluded. The
 * policy is derived exclusively from persisted server-owned fields.
 */
export function isWaitlistCampaignAudienceRegistration(input: {
  status: WaitlistRegistrationStatus;
  eligibilityStatus: WaitlistEligibilityStatus;
  registeredAt: Date;
}): boolean {
  return (
    input.status === "REGISTERED" &&
    input.eligibilityStatus === "ELIGIBLE" &&
    isAtOrBeforeWaitlistRegistrationCutoff(input.registeredAt)
  );
}

/** Shared Prisma predicate for the approved campaign audience policy. */
export function buildWaitlistCampaignAudienceWhere(
  cutoffAt: Date = resolveWaitlistRegistrationCutoffAt(),
): Prisma.WaitlistRegistrationWhereInput {
  return {
    status: "REGISTERED",
    eligibilityStatus: "ELIGIBLE",
    registeredAt: { lte: cutoffAt },
  };
}

/**
 * Pure policy resolver for effective platform fee percent.
 *
 * Eligibility requires a persisted, active, eligible waitlist registration
 * whose normalized email matches the authenticated customer, whose registration
 * timestamp is within the inclusive cutoff, and whose promotion window contains
 * the server-side instant. All non-eligible cases retain the regular fee.
 */
export function resolveWaitlistPricingPolicy(input: {
  registration: WaitlistRegistrationPolicyRecord | null;
  customerEmail: string;
  at: Date;
  regularPlatformFeePercent: number;
}): WaitlistPricingPolicyResult {
  const { registration, at, regularPlatformFeePercent } = input;
  const base: WaitlistPricingPolicyResult = {
    eligible: false,
    promotionApplied: false,
    platformFeePercent: regularPlatformFeePercent,
    regularPlatformFeePercent,
    promotionStartsAt: null,
    promotionEndsAt: null,
    reason: "NO_REGISTRATION",
  };

  const normalizedCustomerEmail = normalizeWaitlistEmail(input.customerEmail);
  if (!registration) {
    return base;
  }

  if (
    normalizedCustomerEmail.length === 0 ||
    normalizeWaitlistEmail(registration.email) !== normalizedCustomerEmail
  ) {
    return { ...base, reason: "EMAIL_MISMATCH" };
  }

  if (registration.status !== "REGISTERED") {
    return { ...base, reason: "REGISTRATION_NOT_ACTIVE" };
  }

  if (registration.eligibilityStatus !== "ELIGIBLE") {
    return { ...base, reason: "REGISTRATION_INELIGIBLE" };
  }

  if (!isAtOrBeforeWaitlistRegistrationCutoff(registration.registeredAt)) {
    return { ...base, reason: "REGISTERED_AFTER_CUTOFF" };
  }

  const promotionStartsAtMs = registration.promotionStartsAt.getTime();
  const promotionEndsAtMs = registration.promotionEndsAt.getTime();
  const atMs = at.getTime();
  if (
    !Number.isFinite(promotionStartsAtMs) ||
    !Number.isFinite(promotionEndsAtMs) ||
    promotionEndsAtMs <= promotionStartsAtMs
  ) {
    return { ...base, reason: "INVALID_PROMOTION_WINDOW" };
  }

  const promotionDates = {
    promotionStartsAt: registration.promotionStartsAt,
    promotionEndsAt: registration.promotionEndsAt,
  };

  if (
    !Number.isFinite(atMs) ||
    !isWithinWaitlistPromotionWindow(at) ||
    atMs < promotionStartsAtMs ||
    atMs >= promotionEndsAtMs
  ) {
    return {
      ...base,
      ...promotionDates,
      reason: "OUTSIDE_PROMOTION_WINDOW",
    };
  }

  return {
    eligible: true,
    promotionApplied: true,
    platformFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
    regularPlatformFeePercent,
    ...promotionDates,
    reason: "PROMOTION_APPLIED",
  };
}
