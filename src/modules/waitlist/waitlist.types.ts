import type {
  WaitlistEligibilityStatus,
  WaitlistRegistrationStatus,
} from "@prisma/client";

/** Persisted registration fields required for pricing eligibility. */
export type WaitlistRegistrationPolicyRecord = {
  id: string;
  email: string;
  status: WaitlistRegistrationStatus;
  eligibilityStatus: WaitlistEligibilityStatus;
  registeredAt: Date;
  promotionStartsAt: Date;
  promotionEndsAt: Date;
};

export type WaitlistPricingPolicyReason =
  | "PROMOTION_APPLIED"
  | "NO_REGISTRATION"
  | "EMAIL_MISMATCH"
  | "REGISTRATION_NOT_ACTIVE"
  | "REGISTRATION_INELIGIBLE"
  | "REGISTERED_AFTER_CUTOFF"
  | "OUTSIDE_PROMOTION_WINDOW"
  | "INVALID_PROMOTION_WINDOW"
  | "CUSTOMER_IDENTITY_UNAVAILABLE"
  | "WAITLIST_LOOKUP_UNAVAILABLE";

export type WaitlistPricingPolicyResult = {
  eligible: boolean;
  promotionApplied: boolean;
  /** Effective platform fee percent to apply to a new provider quote. */
  platformFeePercent: number;
  /** Existing runtime-configurable regular fee, preserved when promo does not apply. */
  regularPlatformFeePercent: number;
  promotionStartsAt: Date | null;
  promotionEndsAt: Date | null;
  reason: WaitlistPricingPolicyReason;
};
