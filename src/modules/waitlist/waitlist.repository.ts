import { getPrismaClient } from "../../config/database.js";
import { normalizeWaitlistEmail } from "./waitlist.policy.js";
import type { WaitlistRegistrationPolicyRecord } from "./waitlist.types.js";

export interface IWaitlistPricingPolicyRepository {
  findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistrationPolicyRecord | null>;
}

export class PrismaWaitlistPricingPolicyRepository implements IWaitlistPricingPolicyRepository {
  async findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistrationPolicyRecord | null> {
    return getPrismaClient().waitlistRegistration.findUnique({
      where: { email: normalizeWaitlistEmail(normalizedEmail) },
      select: {
        id: true,
        email: true,
        status: true,
        eligibilityStatus: true,
        registeredAt: true,
        promotionStartsAt: true,
        promotionEndsAt: true,
      },
    });
  }
}

export interface IWaitlistCustomerIdentityRepository {
  findCustomerEmailById(customerId: string): Promise<string | null>;
}

export class PrismaWaitlistCustomerIdentityRepository implements IWaitlistCustomerIdentityRepository {
  async findCustomerEmailById(customerId: string): Promise<string | null> {
    const user = await getPrismaClient().user.findUnique({
      where: { id: customerId },
      select: { email: true },
    });
    return user?.email ?? null;
  }
}

export const waitlistPricingPolicyRepository =
  new PrismaWaitlistPricingPolicyRepository();
export const waitlistCustomerIdentityRepository =
  new PrismaWaitlistCustomerIdentityRepository();
