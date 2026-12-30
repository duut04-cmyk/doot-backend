import { logger } from "../../config/logger.js";
import {
  normalizeWaitlistEmail,
  resolveWaitlistPricingPolicy,
} from "./waitlist.policy.js";
import {
  waitlistCustomerIdentityRepository,
  waitlistPricingPolicyRepository,
  type IWaitlistCustomerIdentityRepository,
  type IWaitlistPricingPolicyRepository,
} from "./waitlist.repository.js";
import type {
  WaitlistPricingPolicyReason,
  WaitlistPricingPolicyResult,
} from "./waitlist.types.js";

/**
 * Backend-only resolver that loads persisted waitlist state by normalized
 * customer email and applies the side-effect-free pricing policy.
 *
 * Callers must pass the authenticated customer's database email (never a
 * client-supplied promo flag, fee percent, or identity override).
 */
export class WaitlistPricingPolicyResolver {
  constructor(
    private readonly repository: IWaitlistPricingPolicyRepository = waitlistPricingPolicyRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly customerIdentityRepository: IWaitlistCustomerIdentityRepository = waitlistCustomerIdentityRepository,
  ) {}

  async resolveForCustomer(input: {
    customerEmail: string;
    regularPlatformFeePercent: number;
    at?: Date;
  }): Promise<WaitlistPricingPolicyResult> {
    const normalizedEmail = normalizeWaitlistEmail(input.customerEmail);
    const at = input.at ?? this.now();
    const registration =
      normalizedEmail.length > 0
        ? await this.repository.findRegistrationByEmail(normalizedEmail)
        : null;

    return resolveWaitlistPricingPolicy({
      registration,
      customerEmail: normalizedEmail,
      at,
      regularPlatformFeePercent: input.regularPlatformFeePercent,
    });
  }

  /**
   * Resolves pricing policy from the persisted delivery customer's User id.
   *
   * Any failure to establish a persisted identity or waitlist lookup fails
   * closed to the regular runtime fee; promotional pricing is never granted
   * from client-supplied identity or pricing fields.
   */
  async resolveForCustomerId(input: {
    customerId: string;
    regularPlatformFeePercent: number;
    at?: Date;
  }): Promise<WaitlistPricingPolicyResult> {
    const at = input.at ?? this.now();
    const customerId = input.customerId?.trim();
    if (!customerId) {
      return this.regularPolicy(
        input.regularPlatformFeePercent,
        "CUSTOMER_IDENTITY_UNAVAILABLE",
      );
    }

    let customerEmail: string | null;
    try {
      customerEmail =
        await this.customerIdentityRepository.findCustomerEmailById(customerId);
    } catch (error) {
      logger.warn(
        {
          customerId,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_pricing_customer_identity_lookup_failed",
      );
      return this.regularPolicy(
        input.regularPlatformFeePercent,
        "CUSTOMER_IDENTITY_UNAVAILABLE",
      );
    }

    if (!customerEmail || normalizeWaitlistEmail(customerEmail).length === 0) {
      return this.regularPolicy(
        input.regularPlatformFeePercent,
        "CUSTOMER_IDENTITY_UNAVAILABLE",
      );
    }

    try {
      return await this.resolveForCustomer({
        customerEmail,
        regularPlatformFeePercent: input.regularPlatformFeePercent,
        at,
      });
    } catch (error) {
      logger.warn(
        {
          customerId,
          err: error instanceof Error ? error.message : "unknown",
        },
        "waitlist_pricing_registration_lookup_failed",
      );
      return this.regularPolicy(
        input.regularPlatformFeePercent,
        "WAITLIST_LOOKUP_UNAVAILABLE",
      );
    }
  }

  private regularPolicy(
    regularPlatformFeePercent: number,
    reason: WaitlistPricingPolicyReason,
  ): WaitlistPricingPolicyResult {
    return {
      eligible: false,
      promotionApplied: false,
      platformFeePercent: regularPlatformFeePercent,
      regularPlatformFeePercent,
      promotionStartsAt: null,
      promotionEndsAt: null,
      reason,
    };
  }
}

export const waitlistPricingPolicyResolver = new WaitlistPricingPolicyResolver();
