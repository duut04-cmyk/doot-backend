import { describe, expect, it } from "vitest";
import {
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
} from "../src/modules/waitlist/waitlist.constants.js";
import {
  classifyWaitlistPromotionPolicyStatus,
  normalizeWaitlistEmail,
  resolveWaitlistPricingPolicy,
  resolveWaitlistRegistrationEligibilityStatus,
} from "../src/modules/waitlist/waitlist.policy.js";
import { resolveWaitlistPromotionWindow } from "../src/modules/waitlist/waitlist.time.js";
import type { WaitlistRegistrationPolicyRecord } from "../src/modules/waitlist/waitlist.types.js";
import {
  calculateCustomerDeliveryPricing,
  enrichQuoteSnapshotWithCustomerPricing,
  resolveCustomerPayableAmount,
} from "../src/modules/pricing/customer-delivery-pricing.js";

function makeRegistration(
  overrides: Partial<WaitlistRegistrationPolicyRecord> = {},
): WaitlistRegistrationPolicyRecord {
  const promotion = resolveWaitlistPromotionWindow();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "Waitlist.Customer@Example.COM",
    status: "REGISTERED",
    eligibilityStatus: "ELIGIBLE",
    registeredAt: new Date("2026-12-15T10:00:00.000Z"),
    promotionStartsAt: promotion.startsAt,
    promotionEndsAt: promotion.endsAt,
    ...overrides,
  };
}

describe("waitlist eligibility and pricing policy", () => {
  const inPromotion = new Date("2027-02-15T10:00:00.000Z");

  it("normalizes email with the auth convention", () => {
    expect(normalizeWaitlistEmail("  Customer@Example.COM  ")).toBe(
      "customer@example.com",
    );
  });

  it("grants the 5% promotional fee only to an eligible waitlist customer during the promotion", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: makeRegistration(),
      customerEmail: "  waitlist.customer@example.com ",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });

    expect(result).toEqual({
      eligible: true,
      promotionApplied: true,
      platformFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
      regularPlatformFeePercent: 10,
      promotionStartsAt: makeRegistration().promotionStartsAt,
      promotionEndsAt: makeRegistration().promotionEndsAt,
      reason: "PROMOTION_APPLIED",
    });
  });

  it("returns the unchanged regular runtime fee when there is no registration", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: null,
      customerEmail: "regular@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 13,
    });

    expect(result.eligible).toBe(false);
    expect(result.promotionApplied).toBe(false);
    expect(result.platformFeePercent).toBe(13);
    expect(result.regularPlatformFeePercent).toBe(13);
    expect(result.reason).toBe("NO_REGISTRATION");
  });

  it("rejects email mismatches", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: makeRegistration(),
      customerEmail: "someone.else@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.platformFeePercent).toBe(10);
    expect(result.reason).toBe("EMAIL_MISMATCH");
  });

  it("rejects unsubscribed or persisted-ineligible registrations", () => {
    const inactive = resolveWaitlistPricingPolicy({
      registration: makeRegistration({ status: "UNSUBSCRIBED" }),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });
    expect(inactive.eligible).toBe(false);
    expect(inactive.reason).toBe("REGISTRATION_NOT_ACTIVE");

    const ineligible = resolveWaitlistPricingPolicy({
      registration: makeRegistration({ eligibilityStatus: "INELIGIBLE" }),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });
    expect(ineligible.eligible).toBe(false);
    expect(ineligible.reason).toBe("REGISTRATION_INELIGIBLE");
  });

  it("rejects persisted registrations after the cutoff even if marked eligible", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: makeRegistration({
        eligibilityStatus: "ELIGIBLE",
        registeredAt: new Date("2027-01-12T18:29:59.001Z"),
      }),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.reason).toBe("REGISTERED_AFTER_CUTOFF");
  });

  it("accepts a registration exactly at the inclusive cutoff", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: makeRegistration({
        registeredAt: new Date("2027-01-12T18:29:59.000Z"),
      }),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(true);
    expect(result.promotionApplied).toBe(true);
  });

  it("enforces exact promotion window boundaries including the 12 April IST end", () => {
    const registration = makeRegistration();

    const beforeStart = resolveWaitlistPricingPolicy({
      registration,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-01-12T18:29:59.999Z"),
      regularPlatformFeePercent: 10,
    });
    expect(beforeStart.eligible).toBe(false);
    expect(beforeStart.reason).toBe("OUTSIDE_PROMOTION_WINDOW");

    const atStart = resolveWaitlistPricingPolicy({
      registration,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-01-12T18:30:00.000Z"),
      regularPlatformFeePercent: 10,
    });
    expect(atStart.eligible).toBe(true);
    expect(atStart.platformFeePercent).toBe(5);

    const lastIncluded = resolveWaitlistPricingPolicy({
      registration,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-04-12T18:29:59.999Z"),
      regularPlatformFeePercent: 10,
    });
    expect(lastIncluded.eligible).toBe(true);
    expect(lastIncluded.platformFeePercent).toBe(5);

    const atExclusiveEnd = resolveWaitlistPricingPolicy({
      registration,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-04-12T18:30:00.000Z"),
      regularPlatformFeePercent: 10,
    });
    expect(atExclusiveEnd.eligible).toBe(false);
    expect(atExclusiveEnd.platformFeePercent).toBe(10);
    expect(atExclusiveEnd.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
  });

  it("classifies current-policy and historical stored promotion windows", () => {
    expect(
      classifyWaitlistPromotionPolicyStatus({
        promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
        promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
      }),
    ).toBe("CURRENT_POLICY");
    expect(
      classifyWaitlistPromotionPolicyStatus({
        promotionStartsAt: new Date("2026-12-31T18:30:00.000Z"),
        promotionEndsAt: new Date("2027-03-31T18:30:00.000Z"),
      }),
    ).toBe("HISTORICAL_STORED");
  });

  it("preserves a historical stored promotion expiry instead of extending it to the current global expiry", () => {
    const historical = makeRegistration({
      registeredAt: new Date("2026-12-15T10:00:00.000Z"),
      promotionStartsAt: new Date("2026-12-31T18:30:00.000Z"),
      promotionEndsAt: new Date("2027-03-31T18:30:00.000Z"),
    });

    const atNewLaunch = resolveWaitlistPricingPolicy({
      registration: historical,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-01-12T18:30:00.000Z"),
      regularPlatformFeePercent: 10,
    });
    expect(atNewLaunch.eligible).toBe(true);
    expect(atNewLaunch.platformFeePercent).toBe(5);
    expect(atNewLaunch.promotionStartsAt).toEqual(new Date("2026-12-31T18:30:00.000Z"));
    expect(atNewLaunch.promotionEndsAt).toEqual(new Date("2027-03-31T18:30:00.000Z"));

    const lastHistoricalInstant = resolveWaitlistPricingPolicy({
      registration: historical,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-03-31T18:29:59.999Z"),
      regularPlatformFeePercent: 10,
    });
    expect(lastHistoricalInstant.eligible).toBe(true);
    expect(lastHistoricalInstant.platformFeePercent).toBe(5);

    const afterHistoricalExpiry = resolveWaitlistPricingPolicy({
      registration: historical,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-03-31T18:30:00.000Z"),
      regularPlatformFeePercent: 10,
    });
    expect(afterHistoricalExpiry.eligible).toBe(false);
    expect(afterHistoricalExpiry.platformFeePercent).toBe(10);
    expect(afterHistoricalExpiry.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
    expect(afterHistoricalExpiry.promotionEndsAt).toEqual(
      new Date("2027-03-31T18:30:00.000Z"),
    );

    const duringGlobalWindowAfterStoredExpiry = resolveWaitlistPricingPolicy({
      registration: historical,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-04-12T18:29:59.999Z"),
      regularPlatformFeePercent: 10,
    });
    expect(duringGlobalWindowAfterStoredExpiry.eligible).toBe(false);
    expect(duringGlobalWindowAfterStoredExpiry.platformFeePercent).toBe(10);
    expect(duringGlobalWindowAfterStoredExpiry.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
  });

  it("keeps current-policy registrations eligible through April 12 and excludes April 13", () => {
    const current = makeRegistration();
    const atApril12End = resolveWaitlistPricingPolicy({
      registration: current,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-04-12T18:29:59.999Z"),
      regularPlatformFeePercent: 10,
    });
    expect(atApril12End.eligible).toBe(true);
    expect(atApril12End.platformFeePercent).toBe(5);

    const atApril13Start = resolveWaitlistPricingPolicy({
      registration: current,
      customerEmail: "waitlist.customer@example.com",
      at: new Date("2027-04-12T18:30:00.000Z"),
      regularPlatformFeePercent: 10,
    });
    expect(atApril13Start.eligible).toBe(false);
    expect(atApril13Start.platformFeePercent).toBe(10);
    expect(atApril13Start.reason).toBe("OUTSIDE_PROMOTION_WINDOW");
  });

  it("rejects malformed persisted promotion windows", () => {
    const result = resolveWaitlistPricingPolicy({
      registration: makeRegistration({
        promotionStartsAt: new Date("2027-04-13T00:00:00.000Z"),
        promotionEndsAt: new Date("2027-01-13T00:00:00.000Z"),
      }),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });

    expect(result.eligible).toBe(false);
    expect(result.reason).toBe("INVALID_PROMOTION_WINDOW");
  });

  it("computes registration eligibility at the exact cutoff", () => {
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2027-01-12T18:29:59.000Z"),
      }),
    ).toBe("ELIGIBLE");
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2027-01-12T18:29:59.001Z"),
      }),
    ).toBe("INELIGIBLE");
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2026-12-15T00:00:00.000Z"),
        status: "UNSUBSCRIBED",
      }),
    ).toBe("INELIGIBLE");
  });

  it("preserves the existing fee basis, rounding and GST calculation", () => {
    const promo = resolveWaitlistPricingPolicy({
      registration: makeRegistration(),
      customerEmail: "waitlist.customer@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });
    const promoPricing = calculateCustomerDeliveryPricing(
      150,
      promo.platformFeePercent,
    );
    expect(promoPricing).toEqual({
      providerQuoteAmount: 150,
      platformFeePercent: 5,
      platformFeeAmount: 7.5,
      subtotal: 157.5,
      gstPercent: 18,
      gstAmount: 28.35,
      customerPayableAmount: 185.85,
    });

    const regular = resolveWaitlistPricingPolicy({
      registration: null,
      customerEmail: "regular@example.com",
      at: inPromotion,
      regularPlatformFeePercent: 10,
    });
    const regularPricing = calculateCustomerDeliveryPricing(
      150,
      regular.platformFeePercent,
    );
    expect(regularPricing).toEqual({
      providerQuoteAmount: 150,
      platformFeePercent: 10,
      platformFeeAmount: 15,
      subtotal: 165,
      gstPercent: 18,
      gstAmount: 29.7,
      customerPayableAmount: 194.7,
    });

    const snapshot = enrichQuoteSnapshotWithCustomerPricing(
      { amount: 150, currency: "INR" },
      promo.platformFeePercent,
    );
    expect(resolveCustomerPayableAmount(snapshot)).toBe(185.85);
  });
});
