import { describe, expect, it } from "vitest";
import {
  WAITLIST_LAUNCH_AT_ISO,
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
} from "../src/modules/waitlist/waitlist.constants.js";
import {
  isAtOrBeforeWaitlistRegistrationCutoff,
  isWaitlistRegistrationClosedAt,
  isWithinWaitlistPromotionWindow,
  resolveWaitlistLaunchAt,
  resolveWaitlistPromotionWindow,
  resolveWaitlistRegistrationCutoffAt,
} from "../src/modules/waitlist/waitlist.time.js";

describe("waitlist time boundaries", () => {
  it("treats 12 Jan 2027 23:59:59 IST as the inclusive registration cutoff", () => {
    const justBefore = new Date("2027-01-12T18:29:58.999Z");
    const cutoff = new Date("2027-01-12T18:29:59.000Z");
    const firstClosed = new Date("2027-01-12T18:29:59.001Z");

    expect(WAITLIST_REGISTRATION_CUTOFF_AT_ISO).toBe("2027-01-12T18:29:59.000Z");
    expect(cutoff.toISOString()).toBe("2027-01-12T18:29:59.000Z");
    expect(new Date("2027-01-12T23:59:59.000+05:30").toISOString()).toBe(
      "2027-01-12T18:29:59.000Z",
    );

    expect(isAtOrBeforeWaitlistRegistrationCutoff(justBefore)).toBe(true);
    expect(isAtOrBeforeWaitlistRegistrationCutoff(cutoff)).toBe(true);
    expect(isAtOrBeforeWaitlistRegistrationCutoff(firstClosed)).toBe(false);

    expect(isWaitlistRegistrationClosedAt(justBefore)).toBe(false);
    expect(isWaitlistRegistrationClosedAt(cutoff)).toBe(false);
    expect(isWaitlistRegistrationClosedAt(firstClosed)).toBe(true);
  });

  it("starts the launch promotion at 13 Jan 2027 00:00 IST", () => {
    const beforeLaunch = new Date("2027-01-12T18:29:59.999Z");
    const atLaunch = new Date("2027-01-13T00:00:00.000+05:30");

    expect(WAITLIST_LAUNCH_AT_ISO).toBe("2027-01-12T18:30:00.000Z");
    expect(WAITLIST_PROMOTION_STARTS_AT_ISO).toBe(WAITLIST_LAUNCH_AT_ISO);
    expect(atLaunch.toISOString()).toBe("2027-01-12T18:30:00.000Z");
    expect(resolveWaitlistLaunchAt().toISOString()).toBe(WAITLIST_LAUNCH_AT_ISO);

    expect(isWithinWaitlistPromotionWindow(beforeLaunch)).toBe(false);
    expect(isWithinWaitlistPromotionWindow(atLaunch)).toBe(true);
  });

  it("keeps 12 Apr 2027 IST inclusive and excludes 13 Apr 2027 00:00 IST", () => {
    const lastPromoInstant = new Date("2027-04-12T18:29:59.999Z");
    const firstExcludedInstant = new Date("2027-04-12T18:30:00.000Z");

    expect(WAITLIST_PROMOTION_ENDS_AT_ISO).toBe("2027-04-12T18:30:00.000Z");
    expect(new Date("2027-04-13T00:00:00.000+05:30").toISOString()).toBe(
      WAITLIST_PROMOTION_ENDS_AT_ISO,
    );

    expect(isWithinWaitlistPromotionWindow(lastPromoInstant)).toBe(true);
    expect(isWithinWaitlistPromotionWindow(firstExcludedInstant)).toBe(false);
    expect(
      isWithinWaitlistPromotionWindow(new Date("2027-04-13T00:00:00.000+05:30")),
    ).toBe(false);
  });

  it("returns fresh UTC Date copies for policy windows and cutoffs", () => {
    const cutoff = resolveWaitlistRegistrationCutoffAt();
    const window = resolveWaitlistPromotionWindow();

    expect(cutoff.toISOString()).toBe(WAITLIST_REGISTRATION_CUTOFF_AT_ISO);
    expect(window.startsAt.toISOString()).toBe(WAITLIST_PROMOTION_STARTS_AT_ISO);
    expect(window.endsAt.toISOString()).toBe(WAITLIST_PROMOTION_ENDS_AT_ISO);

    window.startsAt.setUTCFullYear(1999);
    cutoff.setUTCFullYear(1999);

    expect(resolveWaitlistPromotionWindow().startsAt.toISOString()).toBe(
      WAITLIST_PROMOTION_STARTS_AT_ISO,
    );
    expect(resolveWaitlistRegistrationCutoffAt().toISOString()).toBe(
      WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
    );
  });

  it("returns false for invalid dates instead of treating them as in-window", () => {
    const invalid = new Date("not-a-date");
    expect(isAtOrBeforeWaitlistRegistrationCutoff(invalid)).toBe(false);
    expect(isWaitlistRegistrationClosedAt(invalid)).toBe(false);
    expect(isWithinWaitlistPromotionWindow(invalid)).toBe(false);
  });
});
