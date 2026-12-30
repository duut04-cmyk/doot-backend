import { describe, expect, it } from "vitest";
import { WaitlistPricingPolicyResolver } from "../src/modules/waitlist/waitlist.pricing-policy.resolver.js";
import { resolveWaitlistPromotionWindow } from "../src/modules/waitlist/waitlist.time.js";
import type {
  IWaitlistCustomerIdentityRepository,
  IWaitlistPricingPolicyRepository,
} from "../src/modules/waitlist/waitlist.repository.js";
import type { WaitlistRegistrationPolicyRecord } from "../src/modules/waitlist/waitlist.types.js";

class FakeWaitlistRepository implements IWaitlistPricingPolicyRepository {
  readonly queries: string[] = [];

  constructor(
    private readonly registration: WaitlistRegistrationPolicyRecord | null | Error,
  ) {}

  async findRegistrationByEmail(
    normalizedEmail: string,
  ): Promise<WaitlistRegistrationPolicyRecord | null> {
    this.queries.push(normalizedEmail);
    if (this.registration instanceof Error) {
      throw this.registration;
    }
    return this.registration;
  }
}

class FakeCustomerIdentityRepository implements IWaitlistCustomerIdentityRepository {
  readonly queries: string[] = [];

  constructor(
    private readonly emailsByCustomerId: Record<string, string | null | Error>,
  ) {}

  async findCustomerEmailById(customerId: string): Promise<string | null> {
    this.queries.push(customerId);
    const value = this.emailsByCustomerId[customerId];
    if (value instanceof Error) {
      throw value;
    }
    return value ?? null;
  }
}

function makeRegistration(): WaitlistRegistrationPolicyRecord {
  const promotion = resolveWaitlistPromotionWindow();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "customer@example.com",
    status: "REGISTERED",
    eligibilityStatus: "ELIGIBLE",
    registeredAt: new Date("2026-12-20T00:00:00.000Z"),
    promotionStartsAt: promotion.startsAt,
    promotionEndsAt: promotion.endsAt,
  };
}

describe("WaitlistPricingPolicyResolver", () => {
  const inPromotion = new Date("2027-01-15T00:00:00.000Z");

  it("loads the persisted registration by normalized email and applies the promotional fee", async () => {
    const repository = new FakeWaitlistRepository(makeRegistration());
    const resolver = new WaitlistPricingPolicyResolver(repository, () => inPromotion);

    const result = await resolver.resolveForCustomer({
      customerEmail: "  Customer@Example.COM ",
      regularPlatformFeePercent: 10,
    });

    expect(repository.queries).toEqual(["customer@example.com"]);
    expect(result.eligible).toBe(true);
    expect(result.promotionApplied).toBe(true);
    expect(result.platformFeePercent).toBe(5);
  });

  it("uses the injected current time when no explicit policy instant is given", async () => {
    const repository = new FakeWaitlistRepository(makeRegistration());
    const afterPromotion = new Date("2027-04-12T18:30:00.000Z");
    const resolver = new WaitlistPricingPolicyResolver(
      repository,
      () => afterPromotion,
    );

    const result = await resolver.resolveForCustomer({
      customerEmail: "customer@example.com",
      regularPlatformFeePercent: 12,
    });

    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(12);
    expect(result.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
  });

  it("accepts an explicit server-side policy instant for deterministic evaluation", async () => {
    const repository = new FakeWaitlistRepository(makeRegistration());
    const resolver = new WaitlistPricingPolicyResolver(
      repository,
      () => new Date("2030-01-01T00:00:00.000Z"),
    );

    const result = await resolver.resolveForCustomer({
      customerEmail: "customer@example.com",
      regularPlatformFeePercent: 10,
      at: inPromotion,
    });

    expect(result.eligible).toBe(true);
    expect(result.platformFeePercent).toBe(5);
  });

  it("uses the regular fee with no registration", async () => {
    const repository = new FakeWaitlistRepository(null);
    const resolver = new WaitlistPricingPolicyResolver(repository, () => inPromotion);

    const result = await resolver.resolveForCustomer({
      customerEmail: "regular@example.com",
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(10);
    expect(result.reason).toBe("NO_REGISTRATION");
  });

  it("does not query the repository for an empty customer email", async () => {
    const repository = new FakeWaitlistRepository(makeRegistration());
    const resolver = new WaitlistPricingPolicyResolver(repository, () => inPromotion);

    const result = await resolver.resolveForCustomer({
      customerEmail: "   ",
      regularPlatformFeePercent: 10,
    });

    expect(repository.queries).toEqual([]);
    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(10);
  });

  it("preserves the regular fee for a persisted inactive registration", async () => {
    const registration = makeRegistration();
    const repository = new FakeWaitlistRepository({
      ...registration,
      status: "UNSUBSCRIBED",
    });
    const resolver = new WaitlistPricingPolicyResolver(repository, () => inPromotion);

    const result = await resolver.resolveForCustomer({
      customerEmail: "customer@example.com",
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(10);
    expect(result.reason).toBe("REGISTRATION_NOT_ACTIVE");
  });

  it("resolves persisted customer identity by customer id and applies promo", async () => {
    const customerId = "22222222-2222-4222-8222-222222222222";
    const repository = new FakeWaitlistRepository(makeRegistration());
    const identities = new FakeCustomerIdentityRepository({
      [customerId]: " Customer@Example.COM ",
    });
    const resolver = new WaitlistPricingPolicyResolver(
      repository,
      () => inPromotion,
      identities,
    );

    const result = await resolver.resolveForCustomerId({
      customerId,
      regularPlatformFeePercent: 10,
    });

    expect(identities.queries).toEqual([customerId]);
    expect(repository.queries).toEqual(["customer@example.com"]);
    expect(result.eligible).toBe(true);
    expect(result.platformFeePercent).toBe(5);
  });

  it.each([
    ["missing identity", {}],
    ["empty identity email", { "22222222-2222-4222-8222-222222222222": "" }],
    [
      "identity lookup error",
      { "22222222-2222-4222-8222-222222222222": new Error("user lookup failed") },
    ],
  ])("fails closed to regular fee for %s", async (_label, emailsByCustomerId) => {
    const customerId = "22222222-2222-4222-8222-222222222222";
    const repository = new FakeWaitlistRepository(makeRegistration());
    const identities = new FakeCustomerIdentityRepository(emailsByCustomerId);
    const resolver = new WaitlistPricingPolicyResolver(
      repository,
      () => inPromotion,
      identities,
    );

    const result = await resolver.resolveForCustomerId({
      customerId,
      regularPlatformFeePercent: 12,
    });

    expect(result.eligible).toBe(false);
    expect(result.promotionApplied).toBe(false);
    expect(result.platformFeePercent).toBe(12);
    expect(result.reason).toBe("CUSTOMER_IDENTITY_UNAVAILABLE");
    expect(repository.queries).toEqual([]);
  });

  it("fails closed to regular fee when waitlist lookup errors", async () => {
    const customerId = "22222222-2222-4222-8222-222222222222";
    const repository = new FakeWaitlistRepository(new Error("waitlist lookup failed"));
    const identities = new FakeCustomerIdentityRepository({
      [customerId]: "customer@example.com",
    });
    const resolver = new WaitlistPricingPolicyResolver(
      repository,
      () => inPromotion,
      identities,
    );

    const result = await resolver.resolveForCustomerId({
      customerId,
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(10);
    expect(result.reason).toBe("WAITLIST_LOOKUP_UNAVAILABLE");
  });
});
