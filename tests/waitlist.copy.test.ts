import { describe, expect, it } from "vitest";
import {
  formatWaitlistPromotionPeriodIst,
  getWaitlistPublicPolicy,
  resolveWaitlistPromotionPeriodIst,
  WAITLIST_POLICY_COPY,
} from "../src/modules/waitlist/waitlist.copy.js";
import {
  buildWaitlistCampaignAudienceWhere,
  isWaitlistCampaignAudienceRegistration,
} from "../src/modules/waitlist/waitlist.policy.js";

describe("centralized waitlist policy copy", () => {
  it("derives launch, promotion, cutoff, regular fee, and GST copy from constants", () => {
    expect(WAITLIST_POLICY_COPY.launchDate).toBe("January 13, 2027");
    expect(WAITLIST_POLICY_COPY.launchDateTimeIst).toBe(
      "January 13, 2027, 00:00:00 IST",
    );
    expect(WAITLIST_POLICY_COPY.promotionPeriodIst).toBe(
      "January 13, 2027 through April 12, 2027 inclusive IST",
    );
    expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).toBe(
      "January 12, 2027, 23:59:59 IST",
    );
    expect(WAITLIST_POLICY_COPY.promotionFeePercent).toBe(5);
    expect(WAITLIST_POLICY_COPY.regularFeeDefaultPercent).toBe(10);
    expect(WAITLIST_POLICY_COPY.regularFeeDescription).toContain("default 10%");
    expect(WAITLIST_POLICY_COPY.gstPercent).toBe(18);
    expect(WAITLIST_POLICY_COPY.gstDescription).toBe(
      "18% GST on the provider quote plus platform fee",
    );
  });

  it("formats user-facing dates without milliseconds and preserves stored windows", () => {
    expect(WAITLIST_POLICY_COPY.launchDateTimeIst).not.toMatch(/\.\d{3}/);
    expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).not.toMatch(/\.\d{3}/);
    expect(
      resolveWaitlistPromotionPeriodIst(
        "2026-12-31T18:30:00.000Z",
        "2027-03-31T18:30:00.000Z",
      ),
    ).toBe("January 13, 2027 through March 31, 2027 inclusive IST");
    expect(
      formatWaitlistPromotionPeriodIst(
        "2026-12-31T18:30:00.000Z",
        "2027-03-31T18:30:00.000Z",
      ),
    ).toBe("January 1, 2027 through March 31, 2027 inclusive IST");
    expect(
      resolveWaitlistPromotionPeriodIst(
        "2027-01-12T18:30:00.000Z",
        "2027-04-12T18:30:00.000Z",
      ),
    ).toBe("January 13, 2027 through April 12, 2027 inclusive IST");
    expect(
      resolveWaitlistPromotionPeriodIst("invalid", "2027-04-12T18:30:00.000Z"),
    ).toBe("January 13, 2027 through April 12, 2027 inclusive IST");
  });

  it("exposes canonical machine-readable and display policy for clients", () => {
    expect(getWaitlistPublicPolicy()).toEqual({
      timeZone: "Asia/Kolkata",
      launchAt: "2027-01-12T18:30:00.000Z",
      registrationCutoffAt: "2027-01-12T18:29:59.000Z",
      promotionStartsAt: "2027-01-12T18:30:00.000Z",
      promotionEndsAt: "2027-04-12T18:30:00.000Z",
      promotionFeePercent: 5,
      regularPlatformFeeDefaultPercent: 10,
      gstPercent: 18,
      display: {
        launchDate: "January 13, 2027",
        launchDateTimeIst: "January 13, 2027, 00:00:00 IST",
        cutoffDateTimeIst: "January 12, 2027, 23:59:59 IST",
        promotionPeriodIst: "January 13, 2027 through April 12, 2027 inclusive IST",
      },
    });
  });

  it("keeps the shared Prisma audience predicate aligned with the policy predicate", () => {
    expect(buildWaitlistCampaignAudienceWhere()).toEqual({
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      registeredAt: { lte: new Date("2027-01-12T18:29:59.000Z") },
    });
    expect(
      isWaitlistCampaignAudienceRegistration({
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        registeredAt: new Date("2027-01-12T18:29:59.000Z"),
      }),
    ).toBe(true);
  });
});
